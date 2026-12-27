import { fitPuzzleSlot, layoutBook } from '@lib/book/layout';
import { bookLimits } from '@lib/book/limits';
import { PUZZLES_PER_PAGE, type PuzzlesPerPage } from '@lib/book/plan';
import { defaultBookSpec, defaultSection, type BookSpec, type SectionSpec } from '@lib/book/spec';
import type { WordLists } from '@lib/book/sections';
import { COVER, getMarketplace, getTrim, minListPrice, printingCost, royalty, royaltyRate, spineWidth, type InkPaperId } from '@lib/kdp';
import { mazePresetFor, type MazeDifficulty } from '@lib/puzzles/maze/presets';
import type { MazeEndpoints } from '@lib/puzzles/maze/types';
import { MAX_GRID_SIZE, MIN_GRID_SIZE } from '@lib/puzzles/wordsearch/limits';
import { presetSize, type MazeSize } from '@lib/tools/maze';
import { EXAMPLE_PRICE, EXAMPLE_PUZZLES, EXAMPLE_THEMES } from './word-search-book';

/*
 * Worked numbers for the royalty, sudoku book, large print, cover, page count and maze book guides, computed at build
 * time from the book builder's own layout and fit checks and from the KDP rules. Pure; the
 * guides' tables draw them. Every book is black ink, priced for Amazon.com.
 */

export type ExampleTrim = '5x8' | '6x9' | '8x10' | '8.5x11';
export type PrintMode = 'standard' | 'compact' | 'full';

/** Standard print, or large print with compact or full-size answer grids. */
const printSettings = (mode: PrintMode): Pick<BookSpec, 'largePrint' | 'largePrintAnswers'> => ({
  largePrint: mode !== 'standard',
  largePrintAnswers: mode === 'full' ? 'full' : 'compact',
});

function section(type: 'wordsearch' | 'sudoku' | 'maze', large: boolean, perPage: PuzzlesPerPage, count: number): SectionSpec {
  const common = { count, perPage };
  if (type === 'sudoku') {
    return { ...defaultSection(type, 's1'), ...common, difficulty: { easy: 34, medium: 33, hard: 33 }, order: 'easiest-first' };
  }
  if (type === 'maze') return { ...defaultSection(type, 's1'), ...common, size: { cols: 10, rows: 10 } };
  return {
    ...defaultSection(type, 's1'),
    ...common,
    gridSize: large ? 13 : 15,
    wordsPerPuzzle: large ? 12 : 15,
    words: { source: 'themes', themes: EXAMPLE_THEMES },
  };
}

export interface GuideBook {
  type: 'wordsearch' | 'sudoku';
  trim: ExampleTrim;
  mode: PrintMode;
  perPage: PuzzlesPerPage;
}

export interface GuideBookResult extends GuideBook {
  /** Four, or the most the builder offers when fewer fit. */
  solutionsPerPage: number;
  pages: number;
  cost: number;
  minPrice: number;
  royalty: number;
}

/** The book as the builder lays it out, or null when the builder doesn't offer that many puzzles a page. */
export function guideBook(book: GuideBook, lists: WordLists, puzzles = EXAMPLE_PUZZLES): GuideBookResult | null {
  const spec: BookSpec = {
    ...defaultBookSpec(),
    trim: book.trim,
    ...printSettings(book.mode),
    solutions: { include: true, perPage: 4 },
    sections: [section(book.type, book.mode !== 'standard', book.perPage, puzzles)],
  };
  const limits = bookLimits(layoutBook(spec, { wordLists: lists }), { wordLists: lists });
  if (!limits.sections[0]!.perPage.includes(book.perPage)) return null;
  // Four solutions a page, or the most that lays out. Fewer make a longer book, whose wider gutter leaves less room.
  for (let solutionsPerPage = 4; solutionsPerPage >= 1; solutionsPerPage--) {
    const layout = layoutBook({ ...spec, solutions: { include: true, perPage: solutionsPerPage } }, { wordLists: lists });
    if (layout.issues.every((issue) => issue.severity !== 'error')) return costedBook(book, solutionsPerPage, layout.pages.length);
  }
  throw new Error(`Guide book doesn’t lay out: ${book.type} ${book.trim} ${book.mode}`);
}

function costedBook(book: GuideBook, solutionsPerPage: number, pages: number): GuideBookResult {
  const costed = printingCost('us', 'black-white', book.trim, pages);
  if (!costed.ok) throw new Error(`No printing cost: ${costed.reason}`);
  return {
    ...book,
    solutionsPerPage,
    pages,
    cost: costed.cost,
    minPrice: minListPrice('us', costed.cost),
    royalty: royalty('us', EXAMPLE_PRICE, costed.cost),
  };
}

export interface PageFit {
  trim: ExampleTrim;
  mode: PrintMode;
  /** Largest word search grid at one puzzle a page. */
  wordSearchGrid: number | null;
  wordSearchPerPage: PuzzlesPerPage[];
  sudokuPerPage: PuzzlesPerPage[];
  /** Largest maze at one a page. */
  maze: { cols: number; rows: number } | null;
}

/** What the builder offers a 100-puzzle section on one trim and print mode. */
export function pageFit(trim: ExampleTrim, mode: PrintMode, lists: WordLists): PageFit {
  const large = mode !== 'standard';
  const limits = (type: 'wordsearch' | 'sudoku' | 'maze', perPage: PuzzlesPerPage, patch: Partial<SectionSpec> = {}) => {
    const spec: BookSpec = {
      ...defaultBookSpec(),
      trim,
      ...printSettings(mode),
      solutions: { include: true, perPage: 4 },
      sections: [{ ...section(type, large, perPage, EXAMPLE_PUZZLES), ...patch } as SectionSpec],
    };
    return bookLimits(layoutBook(spec, { wordLists: lists }), { wordLists: lists });
  };
  const small = { gridSize: MIN_GRID_SIZE } as Partial<SectionSpec>;
  const words = limits('wordsearch', 1);
  const sudoku = limits('sudoku', 1);
  const grid = words.sections[0]!.maxGrid;
  return {
    trim,
    mode,
    wordSearchGrid: grid === null ? null : Math.min(grid, MAX_GRID_SIZE),
    wordSearchPerPage: limits('wordsearch', 1, small).sections[0]!.perPage,
    sudokuPerPage: sudoku.sections[0]!.perPage,
    maze: limits('maze', 1).sections[0]!.maxMaze,
  };
}

export const PER_PAGE_CHOICES = PUZZLES_PER_PAGE;

/**
 * The lowest list price on Amazon.com whose royalty is at least `target`, to the cent.
 * Checked with the royalty function itself, so the step between the two rates is honoured.
 */
export function priceForRoyalty(target: number, cost: number): number {
  const { highRateFrom } = getMarketplace('us');
  const cents = Math.round(highRateFrom * 100);
  const lowRate = royaltyRate('us', highRateFrom - 0.01);
  const highRate = royaltyRate('us', highRateFrom);
  const from = (rate: number, floor: number) => {
    let price = Math.max(floor, Math.floor(((target + cost) / rate) * 100) - 2);
    while (royalty('us', price / 100, cost) < target) price++;
    return price / 100;
  };
  const low = from(lowRate, 1);
  return low < highRateFrom ? low : from(highRate, cents);
}

/** Room for spine lettering: the spine less KDP’s clearance at both folds, in inches. */
export const spineRoom = (pages: number, paper: InkPaperId): number => spineWidth(pages, paper) - 2 * COVER.spineTextClearance;

/**
 * The first even page count whose spine room is at least the full height of type at KDP’s
 * smallest cover size. Our arithmetic, not a KDP rule.
 */
export function smallTypeSpinePages(paper: InkPaperId): number {
  let pages = COVER.spineTextMinPages + 1;
  while (spineRoom(pages, paper) < COVER.minFontSizePt / 72) pages += 2;
  return pages;
}

/** The page count guide’s book: 40 word searches, 40 sudoku two a page and 20 easy kids’ mazes, 8.5 × 11 in. */
export function plannedBook(): BookSpec {
  return {
    ...defaultBookSpec(),
    sections: [
      { ...defaultSection('wordsearch', 's1'), count: 40 },
      { ...defaultSection('sudoku', 's2'), count: 40, perPage: 2 },
      { ...defaultSection('maze', 's3'), count: 20 },
    ],
  };
}

export interface PageChoice {
  label: string;
  pages: number;
  blanks: number;
  cost: number;
}

const withPerPage = (spec: BookSpec, type: SectionSpec['type'], perPage: PuzzlesPerPage): BookSpec => ({
  ...spec,
  sections: spec.sections.map((s) => (s.type === type ? { ...s, perPage } : s)),
});

/** The planned book and one change at a time, each laid out as the builder would. */
export function pageChoices(lists: WordLists): PageChoice[] {
  const base = plannedBook();
  const solutions = (perPage: number): BookSpec => ({ ...base, solutions: { include: true, perPage } });
  const variants: [string, BookSpec][] = [
    ['As above', base],
    ['A title page before each section', { ...base, dividerPages: true }],
    ['Title pages, sections on either side', { ...base, dividerPages: true, startOnRight: false }],
    ['1 solution a page', solutions(1)],
    ['9 solutions a page', solutions(9)],
    ['Sudoku 4 a page', withPerPage(base, 'sudoku', 4)],
    ['Mazes 2 a page', withPerPage(base, 'maze', 2)],
    ['No front matter', { ...base, frontMatter: { title: false, copyright: false, belongsTo: false, howToPlay: false } }],
  ];
  return variants.map(([label, spec]) => {
    const layout = layoutBook(spec, { wordLists: lists });
    const error = layout.issues.find((issue) => issue.severity === 'error');
    if (error) throw new Error(`Page choice “${label}” doesn’t lay out: ${error.message}`);
    const costed = printingCost('us', spec.paper, spec.trim, layout.pageCount);
    if (!costed.ok) throw new Error(`No printing cost: ${costed.reason}`);
    return { label, pages: layout.pageCount, blanks: layout.plan.blankPages, cost: costed.cost };
  });
}

export interface KidsMaze {
  trim: ExampleTrim;
  difficulty: MazeDifficulty;
  /** The level’s size, or the largest the page takes when that is smaller. */
  size: MazeSize;
  /** True when the page is too small for the level’s own size. */
  shrunk: boolean;
  /** Side of one printed square, in inches. */
  cell: number;
  /** Whether that size also fits two a page. */
  twoPerPage: boolean;
}

/** A 60-maze kids’ section at one level, one a page, as the builder fits it. `ends` overrides the level’s Finish. */
export function kidsMaze(trim: ExampleTrim, difficulty: MazeDifficulty, ends?: MazeEndpoints): KidsMaze {
  const preset = mazePresetFor('kids', difficulty);
  const { algorithm } = preset;
  const endpoints = ends ?? preset.endpoints;
  const usual = presetSize('kids', difficulty, null);
  const spec = (size: MazeSize, perPage: PuzzlesPerPage): BookSpec => ({
    ...defaultBookSpec(),
    trim: getTrim(trim).id,
    sections: [{ ...defaultSection('maze', 's1'), count: 60, perPage, difficulty, algorithm, endpoints, size }],
  });
  const max = bookLimits(layoutBook(spec(usual, 1))).sections[0]!.maxMaze;
  if (!max) throw new Error(`No kids’ maze fits ${trim}.`);
  const size = presetSize('kids', difficulty, max);
  const layout = layoutBook(spec(size, 1));
  const fit = fitPuzzleSlot(layout.spec, layout.pages.find((p) => p.kind === 'puzzles')!.slots[0]!, {});
  if (!fit.ok || !('cell' in fit.layout)) throw new Error(`Guide maze doesn’t fit: ${trim} ${difficulty}`);
  return {
    trim,
    difficulty,
    size,
    shrunk: size.cols !== usual.cols || size.rows !== usual.rows,
    cell: fit.layout.cell / 72,
    twoPerPage: layoutBook(spec(size, 2)).issues.every((issue) => issue.severity !== 'error'),
  };
}
