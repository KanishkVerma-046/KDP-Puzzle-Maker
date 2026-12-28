import {
  contentBox,
  getTrim,
  PAPERBACK_TRIMS,
  GUTTER_BANDS,
  interiorPageSize,
  marginsFor,
  validateInterior,
  type ContentBox,
  type InteriorIssueCode,
  type Margins,
  type Size,
} from '@lib/kdp';
import { checkClues, missingClues } from '@lib/clues';
import { characterProblem, QUOTE_MAX, shortQuote } from '@lib/printable-text';
import {
  DEFAULT_ANSWER_STYLE,
  fitAnswerThumbnail,
  fitCrosswordSlot,
  fitFillinPage,
  crosswordSize,
  fitMaze,
  fitScramblePage,
  fitSudoku,
  fitWordSearch,
  layoutPageNumber,
  MAZE_STYLES,
  pageBody,
  clueEntries,
  scramblePool,
  sheetGrid,
  SUDOKU_STYLES,
  thumbnailBoxes,
  WORD_SEARCH_STYLES,
  type Box,
  type ClueList,
  type HeadingLayout,
  type PageNumberLayout,
  type SellerFontId,
} from '@lib/pdf/fit';
import { missingChars, sellerFont } from '@lib/pdf/seller-font';
import type { MazeSide, SudokuDifficulty, SudokuGridSize } from '@lib/puzzles';
import { FILLIN_SIZES, type FillinSize } from '@lib/puzzles/fillin/limits';
import type { ClueMap } from '@lib/clues';
import { CROSSWORD_LIMITS } from '@lib/puzzles/crossword/limits';
import type { CrosswordResult } from '@lib/puzzles';
import { crosswordKey, crosswordList, crosswordSections, type CrosswordLookup } from './crossword';
import { MAZE_MIN_CELL_IN } from '@lib/puzzles/maze/presets';
import { MAZE_SHAPE_MIN } from '@lib/puzzles/maze/shape';
import { orderCount } from '@lib/puzzles/scramble/orders';
import { normalizeWord } from '@lib/puzzles/wordsearch/normalize';
import { MIN_GRID_SIZE } from '@lib/puzzles/wordsearch/limits';
import { SHAPE_MIN_SIZE } from '@lib/puzzles/wordsearch/shapes';
import { cellRefusal, cellShapeRefusal, MAZE_LIMITS, mazeSizeOf, minSizeOf, shapeRefusal, shapeSizeProblem, type CellChange, type ShapeFixes } from '@lib/tools/maze';
import type { PuzzleKind } from '@lib/workers/protocol';
import {
  layoutBelongsToPage,
  layoutCopyrightPage,
  layoutDividerPage,
  layoutHowToPlayPage,
  layoutSolutionsHeading,
  layoutTitlePage,
  unsupportedCharacter,
  type PageDrawingResult,
} from './front-matter';
import { BLANK_PAGES_NOTE, planBook, PUZZLES_PER_PAGE, SOLUTIONS_PER_PAGE, type BookPlan, type PlanBlock } from './plan';
import { bookClueMode, cluesOf, messageClashes, messageOf, scrambleCluesOf, scrambleProblems, sectionLevels, sudokuLevels, themeOf, wordPool, wordSourceProblems, type WordLists } from './sections';
import { normalizeMessage } from '@lib/puzzles/wordsearch/message';
import { BOOK_LIMITS, bookSizePhrase, validateBookSpec, type BookSpec, type MazeSectionSpec, type FillinSectionSpec, type CrosswordSectionSpec, type ScrambleSectionSpec, type SectionSpec, type WordSearchSectionSpec } from './spec';

/*
 * layoutBook(spec): the book page by page, for T15 to draw and T16 to show. Page counts
 * and block positions are planBook's (tested over random specs). Order of work, because
 * the margins depend on the page count (docs/book.md): the plan gives the final, even
 * page count; that count sets the gutter; the gutter sets each page's content box; a
 * footer band for page numbers comes off the bottom of the box; the rest (the body) is
 * split into slots, and every puzzle and solution is fit-checked in its real slot.
 * Problems come back as issues, never thrown.
 */

export type BookPageKind = 'title' | 'copyright' | 'belongs-to' | 'how-to-play' | 'divider' | 'puzzles' | 'solutions' | 'blank';

/** One puzzle, or one solution, and where it goes on its page. */
export interface BookSlot {
  section: number;
  /** The puzzle's position in its section, from 0, in book order. */
  index: number;
  /** "Puzzle 37" (global numbering) or "Sudoku 12" (per section); a solution has its puzzle's label. */
  label: string;
  /** Shown after the label on the puzzle page: a word search's theme list ("Animals"). */
  title?: string;
  box: Box;
}

export interface BookPage {
  /** From 1; odd pages are right-hand pages. */
  number: number;
  side: 'right' | 'left';
  kind: BookPageKind;
  /** How-to-play, section title, puzzle and solutions pages: the puzzle type. */
  type?: PuzzleKind;
  /** Section title, puzzle and solutions pages, and start-on-right blanks: the section. */
  section?: number;
  /** contentBox() for the final page count, in points. */
  content: ContentBox;
  /** The content box less the page-number band (when the book has page numbers): what renderers fill. */
  body: Box;
  /**
   * Null when page numbers are off, on the title page, section title pages and blank pages, and on the other
   * front matter unless `frontMatterNumbers` is on. A number is always the page's own.
   */
  pageNumber: PageNumberLayout | null;
  /** The "Solutions" heading, on the first solutions page only (the slots sit below it). */
  heading: HeadingLayout | null;
  /** Puzzle or solution slots, in reading order; empty on other pages. */
  slots: BookSlot[];
}

export type BookIssueCode =
  | 'spec'
  | BookPlan['issues'][number]['code']
  | InteriorIssueCode
  | 'puzzles-dont-fit'
  | 'solutions-dont-fit'
  | 'front-matter-doesnt-fit'
  | 'unsupported-character'
  | 'empty-title'
  | 'page-style-no-room'
  | 'font-missing'
  | 'font-not-used'
  | 'solutions-mentioned'
  | ReturnType<typeof wordSourceProblems>[number]['code']
  | 'message-clash'
  | 'shape-words'
  | 'shape-fewer'
  | 'maze-shape'
  | 'maze-cells'
  | 'clues-ignored'
  | 'clue-unused'
  | 'words-repeat'
  | 'crossword-unplaced'
  | 'crossword-left-out'
  | 'crossword-thin'
  | 'blank-pages';

export interface BookIssue {
  code: BookIssueCode;
  /** 'error' stops the PDF; a 'note' is for the seller to read. */
  severity: 'error' | 'note';
  message: string;
  /** The spec field to change, when there is one. */
  path?: string;
  section?: number;
  /** Crossword words with no crossing (grid form), for “Leave them out”. */
  words?: string[];
}

export interface BookLayout {
  crosswords?: BookCrosswords;
  /** The spec as laid out: validated, with defaults filled in. */
  spec: BookSpec;
  plan: BookPlan;
  /** The printed page count (even): plan.totalPages. */
  pageCount: number;
  /** For the final page count (or the nearest KDP gutter band when it's outside KDP's range). */
  margins: Margins;
  /** PDF page size in inches. */
  pageSize: Size;
  pages: BookPage[];
  issues: BookIssue[];
  /** The seller's font, when the spec names one and it has been read (R14). Absent otherwise. */
  face?: SellerFontId;
}

export interface LayoutContext {
  /** The made crosswords (R31); without one, its page isn't checked. */
  crosswords?: CrosswordLookup;
  /** Theme lists by id, for word search titles, fit checks and list checks. */
  wordLists?: WordLists;
  /** The copyright page's {year}, for its fit check; default this year. The PDF uses its creation date's. */
  year?: number;
  /** The seller's font as read (registerSellerFont). Used only when the spec names its file. */
  face?: SellerFontId;
}

const SECTION_NAMES: Record<PuzzleKind, string> = { wordsearch: 'Word Search', sudoku: 'Sudoku', maze: 'Maze', scramble: 'Word Scramble', fillin: 'Number Fill-In', crossword: 'Crossword' };
const LEVEL_NAMES: Record<string, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard', expert: 'Expert' };

/** "Section 2 (Sudoku)": how issues name a section. */
export const sectionName = (spec: BookSpec, section: number): string => `Section ${section + 1} (${spec.sections[section]!.title || SECTION_NAMES[spec.sections[section]!.type]})`;

/** The label of puzzle `index` of `section`, shared by the puzzle and its solution. */
export function puzzleLabel(spec: BookSpec, section: number, index: number): string {
  if (spec.numbering === 'per-section') {
    const s = spec.sections[section]!;
    return `${s.title || SECTION_NAMES[s.type]} ${index + 1}`;
  }
  const before = spec.sections.slice(0, section).reduce((n, s) => n + s.count, 0);
  return `Puzzle ${before + index + 1}`;
}

/** A section's name, or its type's when it has none. */
const sectionTitle = (s: BookSpec['sections'][number]): string => s.title.trim() || SECTION_NAMES[s.type];

/** What a section's title page says. */
export const dividerText = (spec: BookSpec, section: number): { title: string; line: string } => {
  const s = spec.sections[section]!;
  return { title: sectionTitle(s), line: s.dividerLine ?? '' };
};

/** "1", "1 or 2", "1, 2 or 4". */
const orList = (items: readonly (string | number)[]) => (items.length < 2 ? String(items[0]) : `${items.slice(0, -1).join(', ')} or ${items.at(-1)}`);

/** "4 to 6", "4", "4 or 6". */
function choices(values: readonly number[]): string {
  const contiguous = values.every((v, i) => i === 0 || v === values[i - 1]! + 1);
  return contiguous && values.length > 2 ? `${values[0]} to ${values.at(-1)}` : orList(values);
}

/** The cells of a puzzle page: the whole body for one puzzle, or the sheet grid (mazes in two columns). */
export function puzzleCells(type: PuzzleKind, body: Box, perPage: number, largePrint: boolean): Box[] {
  if (perPage === 1) return [body];
  const style = largePrint ? 'largePrint' : 'standard';
  if (type === 'scramble' || type === 'fillin' || type === 'crossword') {
    // Lists read best wide: two to a page sit one over the other, as the maker prints them.
    return sheetGrid(body, { count: perPage, largePrint, labelRoom: 0, columns: perPage === 2 ? 1 : 2 });
  }
  if (type === 'wordsearch') {
    // Each word search keeps its own heading; the label room steers the column choice.
    return sheetGrid(body, { count: perPage, largePrint, labelRoom: 1.75 * WORD_SEARCH_STYLES[style].heading.size });
  }
  const labelRoom = 2 * (type === 'sudoku' ? SUDOKU_STYLES : MAZE_STYLES)[style].label.size;
  return sheetGrid(body, { count: perPage, largePrint, labelRoom, ...(type === 'maze' && { columns: 2 }) });
}

/** What a puzzle's fit check needs besides its slot: the words in its bank, the sudoku level, where a maze exits. */
export interface PuzzleContent {
  words?: readonly string[];
  /** Clue mode: the clues to fit; without it, those of `words`. */
  clues?: ClueList;
  level?: SudokuDifficulty;
  exitSide?: MazeSide;
  /** The finished crossword: its page is laid out from its grid. */
  crossword?: CrosswordResult;
}

/** Each section's made crosswords, by puzzle; absent until made. */
export type BookCrosswords = readonly (readonly (CrosswordResult | undefined)[] | undefined)[];

/**
 * The fit check of a puzzle in its slot, as T15 draws it: the label (and a word search's
 * theme, a sudoku's or maze's level) heads it; several to a page are compact, each centred
 * in its slot with its label. Before the puzzles exist, a word search is checked with the
 * longest words it could get.
 */
export function fitPuzzleSlot(spec: BookSpec, slot: BookSlot, content: PuzzleContent = {}) {
  const section = spec.sections[slot.section]!;
  const { largePrint } = spec;
  const compact = section.perPage > 1;
  switch (section.type) {
    case 'wordsearch': {
      const map = cluesOf(section);
      const clues = content.clues ?? (map && content.words ? { entries: clueEntries(content.words, map) } : undefined);
      return fitWordSearch(
        slot.box,
        { rows: section.gridSize, cols: section.gridSize, words: content.words ?? [], message: messageOf(section, slot.index), ...(clues && { clues }) },
        { mode: 'puzzle', largePrint, title: slot.title ? `${slot.label}: ${slot.title}` : slot.label, answerStyle: section.answerStyle, compact },
      );
    }
    case 'sudoku':
      return fitSudoku(slot.box, { mode: 'puzzle', largePrint, title: slot.label, compact, size: section.size ?? 9, ...(content.level && { difficultyLabel: LEVEL_NAMES[content.level] }) });
    case 'scramble': {
      const pool = scramblePool(content.words ?? [], section.hint, scrambleCluesOf(section));
      const title = slot.title ? `${slot.label}: ${slot.title}` : slot.label;
      return fitScramblePage(slot.box, pool, { mode: 'puzzle', largePrint, title, perPage: 1, total: 1, first: 0, count: section.wordsPerPuzzle, answerLines: section.answerLines, answerPage: spec.solutions.include, compact, hintByLetters: true });
    }
    case 'crossword': {
      // Until the puzzle is made there is nothing to measure.
      if (!content.crossword) return { ok: true as const, layout: { heading: null } };
      return fitCrosswordSlot(slot.box, content.crossword, crosswordList(section, largePrint).clues, { largePrint, label: slot.label, compact });
    }
    case 'fillin':
      return fitFillinPage(slot.box, { mode: 'puzzle', largePrint, title: slot.label, perPage: 1, total: 1, first: 0, size: section.size, compact, answerPage: false });
    case 'maze':
      return fitMaze(slot.box, {
        ...sectionSize(section),
        endpoints: section.endpoints,
        ...(section.cellStyle && { cellStyle: section.cellStyle }),
        ...(content.exitSide && { exitSide: content.exitSide }),
        mode: 'puzzle',
        minCellSizeIn: MAZE_MIN_CELL_IN[section.audience],
        largePrint,
        title: slot.label,
        difficultyLabel: LEVEL_NAMES[section.difficulty],
        compact,
      });
  }
}

/** A maze section's size as the fit checks read it (a circular maze's is its rings). */
export const sectionSize = (section: MazeSectionSpec) => mazeSizeOf({ ...section.size, cellStyle: section.cellStyle, rings: section.rings });

/** A solution thumbnail's options in its slot: the fit check's, and the renderer's. */
export function solutionSlotOptions(spec: BookSpec, slot: BookSlot) {
  const section = spec.sections[slot.section]!;
  return {
    label: slot.label,
    largePrint: spec.largePrint,
    largePrintAnswers: spec.largePrintAnswers,
    ...(section.type === 'wordsearch' && { answerStyle: section.answerStyle, ...clueOption(section) }),
  };
}

const clueOption = (section: WordSearchSectionSpec) => {
  const clues = cluesOf(section);
  return clues ? { clues } : {};
};

/** Every clue a puzzle of this section could print, and how many it takes: the fit checks' worst case. */
function worstClues(section: WordSearchSectionSpec): ClueList | null {
  const map = cluesOf(section);
  if (!map || section.words.source !== 'custom') return null;
  return { entries: clueEntries(section.words.list, map), pick: section.wordsPerPuzzle };
}

/** The fit check of a solution thumbnail in its slot; a word scramble's needs its theme list. */
export function fitSolutionSlot(spec: BookSpec, slot: BookSlot, lists: WordLists = {}, crossword?: CrosswordResult) {
  const section = spec.sections[slot.section]!;
  const options = solutionSlotOptions(spec, slot);
  switch (section.type) {
    case 'wordsearch': {
      const clues = worstClues(section);
      return fitAnswerThumbnail('wordsearch', slot.box, { rows: section.gridSize, cols: section.gridSize, words: [], message: messageOf(section, slot.index), ...(clues && { clues }) }, options);
    }
    case 'sudoku':
      return fitAnswerThumbnail('sudoku', slot.box, { size: section.size ?? 9 }, options);
    case 'scramble':
      return fitAnswerThumbnail('scramble', slot.box, { words: usablePool(section, slot.index, lists) ?? [], count: section.wordsPerPuzzle }, options);
    case 'crossword':
      // Three squares, the least a grid has, until it is made.
      return fitAnswerThumbnail('crossword', slot.box, crossword ? crosswordSize(crossword) : { cols: 3, rows: 3 }, options);
    case 'fillin':
      return fitAnswerThumbnail('fillin', slot.box, { size: section.size }, options);
    case 'maze':
      return fitAnswerThumbnail('maze', slot.box, { ...sectionSize(section), endpoints: section.endpoints, ...(section.cellStyle && { cellStyle: section.cellStyle }) }, options);
  }
}

/** A scramble puzzle's list, when it is loaded and every word of it can be measured. */
function usablePool(section: ScrambleSectionSpec, index: number, lists: WordLists): readonly string[] | null {
  const pool = wordPool(section, index, lists);
  if (!pool) return null;
  try {
    for (const word of pool) normalizeWord(word);
  } catch {
    return null;
  }
  return pool;
}

/**
 * The puzzles of a word scramble section whose fit can differ: the first and the last to
 * take each of its lists (the shortest and the longest heading).
 */
export function scrambleProbes(section: ScrambleSectionSpec): number[] {
  const lists = section.words.source === 'themes' ? section.words.themes.length : 1;
  const all = Array.from({ length: lists }, (_, i) => [i, section.count - 1 - i]).flat();
  return [...new Set(all.filter((i) => i >= 0 && i < section.count))];
}

/** The worst case a slot is checked with before generation: the longest words, every level the slot could get. */
export function worstCases(spec: BookSpec, slot: BookSlot, lists: WordLists, crosswords?: BookCrosswords): PuzzleContent[] | null {
  const section = spec.sections[slot.section]!;
  if (section.type === 'crossword') {
    const crossword = crosswords?.[slot.section]?.[slot.index];
    return crossword ? [{ crossword }] : null;
  }
  if (section.type === 'wordsearch') {
    const pool = wordPool(section, slot.index, lists);
    if (!pool || pool.length < section.wordsPerPuzzle) return null;
    // Trimmed as the engine draws them: a stray tab or BOM is not part of the word.
    const clues = worstClues(section);
    return [{ words: pool.map((w) => w.trim()).sort((a, b) => b.length - a.length).slice(0, section.wordsPerPuzzle), ...(clues && { clues }) }];
  }
  if (section.type === 'scramble') {
    const pool = usablePool(section, slot.index, lists);
    return pool && pool.length >= section.wordsPerPuzzle ? [{ words: pool }] : null;
  }
  if (section.type === 'sudoku') {
    // 'easiest-first' reorders after generation, so any of the section's levels may land here.
    const levels = section.order === 'easiest-first' ? sectionLevels(section) : [sudokuLevels(section)[slot.index]!];
    return levels.map((level) => ({ level }));
  }
  return [{}];
}

/** The sudoku grid sizes a book uses, largest first (its how-to-play page follows them). */
export function bookSudokuSizes(spec: BookSpec): SudokuGridSize[] {
  const sizes = new Set(spec.sections.flatMap((s) => (s.type === 'sudoku' ? [s.size ?? 9] : [])));
  return [...sizes].sort((a, b) => b - a);
}

/** The page count margins are worked out for: the book's, or the nearest KDP gutter band's end outside KDP's range. */
export function marginPageCount(pageCount: number): number {
  const { bands } = GUTTER_BANDS;
  return Math.min(Math.max(pageCount, bands[0].minPages), bands.at(-1)!.maxPages);
}

/** Ink and paper, page count and gutter, without the plan's own KDP issues repeated. */
const PLAN_CODES = new Set<string>(['page-count-too-low', 'page-count-too-high', 'ink-paper-unavailable']);

/** Lays the book out page by page, with every problem as an issue. */
export function layoutBook(input: BookSpec, { wordLists = {}, year = new Date().getUTCFullYear(), face: read, crosswords: lookup }: LayoutContext = {}): BookLayout {
  const { spec, issues: specIssues } = validateBookSpec(input);
  const issues: BookIssue[] = specIssues.map((i) => ({ code: 'spec', severity: 'error', message: i.message, ...(i.path && { path: i.path }) }));
  const trim = getTrim(spec.trim);
  const { largePrint } = spec;

  // 1. Pages: planBook decides every block and the final, even count.
  const plan = planOf(spec, trim);
  for (const issue of plan.issues) issues.push({ code: issue.code, severity: 'error', message: issue.message });
  const pageCount = plan.totalPages;

  // 2. Margins for that count. Outside KDP's range (an issue already) the nearest gutter band
  // stands in, so the book still lays out.
  const marginCount = marginPageCount(pageCount);
  const margins = marginsFor({ pageCount: marginCount, bleed: spec.bleed, profile: spec.margins });
  const pageSize = interiorPageSize(trim, { bleed: spec.bleed });
  for (const issue of validateInterior({ trim, pageCount, paper: spec.paper, bleed: spec.bleed, pageSize, margins }).issues) {
    if (!PLAN_CODES.has(issue.code)) issues.push({ code: issue.code, severity: 'error', message: issue.message });
  }

  // 3. Content boxes depend only on the side: one per side for the whole book.
  const boxes = {
    right: contentBox({ trim, pageCount: marginCount, pageNumber: 1, bleed: spec.bleed, profile: spec.margins }),
    left: contentBox({ trim, pageCount: marginCount, pageNumber: 2, bleed: spec.bleed, profile: spec.margins }),
  };
  const numbered = spec.pageNumbers.show;

  const pages = plan.blocks.flatMap((block) => blockPages(spec, block, boxes, wordLists));
  for (const page of pages) {
    if (numbered && showsNumber(page.kind, spec.frontMatterNumbers)) {
      page.pageNumber = layoutPageNumber(page.content, page.number, { side: page.side, position: spec.pageNumbers.position, largePrint });
    }
  }

  // Text the fonts can't print can't be measured either: the fit checks wait until it's fixed.
  if (spec.pageStyle && spec.margins === 'minimum') {
    issues.push({
      code: 'page-style-no-room',
      severity: 'error',
      path: 'pageStyle',
      message: 'This book uses KDP’s minimum margins, which leave no room for a page border. Set the page style to None.',
    });
  }
  const crosswords: BookCrosswords = lookup ? crosswordSections(spec).map((items) => items?.map((item) => lookup(crosswordKey(spec.seed, item)))) : [];
  issues.push(...crosswordIssues(spec, crosswords));
  const characters = characterIssues(spec);
  issues.push(...wordSourceIssues(spec, wordLists), ...mazeShapeIssues(spec, pages), ...characters, ...messageClashNotes(spec, wordLists), ...clueNotes(spec), ...repeatNotes(spec, wordLists));
  if (characters.length === 0) issues.push(...fitIssues(spec, pages, wordLists, crosswords), ...frontMatterIssues(spec, pages, year));
  if (spec.frontMatter.title && !spec.title.trim()) {
    issues.push({ code: 'empty-title', severity: 'note', path: 'title', message: 'The title page is on but the title is empty. Add a title, or turn the title page off.' });
  }
  if (spec.frontMatter.title && !spec.solutions.include) issues.push(...solutionMentions(spec));
  if (plan.blankPages > 0) {
    const n = plan.blankPages;
    issues.push({ code: 'blank-pages', severity: 'note', message: `This book has ${n} blank ${n === 1 ? 'page' : 'pages'}. ${BLANK_PAGES_NOTE}` });
  }
  // The seller's font changes how titles and headings are drawn, never where anything goes.
  const face = spec.titleFont && read && sellerFont(read).fileName === spec.titleFont ? read : undefined;
  if (spec.titleFont && !face) {
    issues.push({
      code: 'font-missing',
      severity: 'error',
      path: 'titleFont',
      message: `This book uses your font “${spec.titleFont}” for titles and headings, and the font file isn’t saved with the book. Choose the file again, or remove it.`,
    });
  } else if (face && characters.length === 0) {
    issues.push(...fontNotes(spec, pages, face, year));
  }
  const layout = { spec, plan, pageCount, margins, pageSize, pages, issues, ...(face && { face }), ...(crosswords.length > 0 && { crosswords }) };
  return spec.dividerPages && issues.some((i) => BLAMED[i.code]) ? { ...layout, issues: blameDividers(spec, issues, { wordLists, year, ...(face && { face }), ...(lookup && { crosswords: lookup }) }) } : layout;
}

/** What the seller's font couldn't set, as one note. */
function fontNotes(spec: BookSpec, pages: readonly BookPage[], face: SellerFontId, year: number): BookIssue[] {
  const where = `in ${bookSizePhrase(spec)}`;
  const answerStyle = spec.sections.find((s) => s.type === 'wordsearch')?.answerStyle ?? DEFAULT_ANSWER_STYLE;
  const kept = new Set<string>();
  for (const page of pages) {
    let result: PageDrawingResult | null = null;
    if (page.kind === 'title') result = layoutTitlePage(spec, page.body, where, face);
    else if (page.kind === 'copyright') result = layoutCopyrightPage(spec, page.body, year, where, face);
    else if (page.kind === 'belongs-to') result = layoutBelongsToPage(page.body, spec.largePrint, where, face);
    else if (page.kind === 'how-to-play') result = layoutHowToPlayPage(page.type!, page.body, { largePrint: spec.largePrint, answerStyle, sudokuSizes: bookSudokuSizes(spec), solutions: spec.solutions.include, clues: bookClueMode(spec.sections) }, where, face);
    else if (page.kind === 'divider') result = layoutDividerPage(dividerText(spec, page.section!), page.body, spec.largePrint, where, face);
    else if (page.kind === 'puzzles') {
      for (const s of page.slots) {
        const heading = s.title ? `${s.label}: ${s.title}` : s.label;
        if (missingChars(face, heading).length > 0) kept.add(heading);
      }
    }
    if (result?.ok) for (const text of result.kept ?? []) kept.add(text);
  }
  if (kept.size === 0) return [];
  const missing = missingChars(face, [...kept].join(''));
  const named = [...kept].slice(0, 3).map((text) => `“${shortQuote(text)}”`);
  const more = kept.size > 3 ? ` and ${kept.size - 3} more` : '';
  const why = missing.length > 0 ? `it has no ${missing.slice(0, 12).map((c) => `“${c}”`).join(', ')}` : 'it doesn’t fit there';
  return [{ code: 'font-not-used', severity: 'note', path: 'titleFont', message: `Your font isn’t used for ${named.join(', ')}${more}: ${why}. That text stays in the book’s own font.` }];
}

/** Title page text that speaks of solutions in a book without them. The words are the seller's: a note, never a change. */
const solutionMentions = (spec: BookSpec): BookIssue[] =>
  (['title', 'subtitle', 'author'] as const)
    .filter((field) => /\b(solutions?|answers?)\b/i.test(spec[field]))
    .map((field) => ({
      code: 'solutions-mentioned',
      severity: 'note',
      path: field,
      message: `Solutions are off, but the ${field} on the title page mentions solutions or answers. Change it, or turn solutions back on.`,
    }));

const FRONT_MATTER = new Set<BookPageKind>(['copyright', 'belongs-to', 'how-to-play']);

/** Whether a page of this kind shows its number: never a title page (the book's or a section's) or a blank; other front matter by choice. */
const showsNumber = (kind: BookPageKind, frontMatterNumbers: boolean): boolean =>
  kind !== 'title' && kind !== 'divider' && kind !== 'blank' && (frontMatterNumbers || !FRONT_MATTER.has(kind));

/** The pages of one plan block, with their slots. */
function blockPages(spec: BookSpec, block: PlanBlock, boxes: Record<'right' | 'left', ContentBox>, lists: WordLists): BookPage[] {
  return Array.from({ length: block.pages }, (_, i): BookPage => {
    const number = block.firstPage + i;
    const side = number % 2 === 1 ? 'right' : 'left';
    const content = boxes[side];
    const body = spec.pageNumbers.show ? pageBody(content, spec.largePrint) : { x: content.x, y: content.y, width: content.width, height: content.height };
    const page: BookPage = { number, side, kind: block.kind, content, body, pageNumber: null, heading: null, slots: [] };
    if ('type' in block) page.type = block.type;
    if ('section' in block) page.section = block.section;
    if (block.kind === 'puzzles' || block.kind === 'solutions') {
      const items = i === block.pages - 1 ? block.lastPageItems : block.perPage;
      let area = body;
      if (block.kind === 'solutions' && block.section === 0 && i === 0) {
        const solutions = layoutSolutionsHeading(body, spec.largePrint);
        page.heading = solutions.heading;
        area = solutions.area;
      }
      const cells = block.kind === 'puzzles' ? puzzleCells(block.type, area, block.perPage, spec.largePrint) : thumbnailBoxes(area, block.perPage, { largePrint: spec.largePrint });
      let used = cells.slice(0, items);
      if (block.kind === 'puzzles' && items < block.perPage) {
        // A section's last page with rows left empty: the rows it uses are centred on the page.
        const dy = (Math.min(...used.map((c) => c.y)) - area.y) / 2;
        used = used.map((c) => ({ ...c, y: c.y - dy }));
      }
      page.slots = used.map((box, k) => slot(spec, block.section, i * block.perPage + k, box, lists));
    }
    return page;
  });
}

/** Puzzle `index` of `section` in `box`: its label and, for a word search, its theme's title. */
export function slot(spec: BookSpec, section: number, index: number, box: Box, lists: WordLists): BookSlot {
  const s = spec.sections[section]!;
  const theme = s.type === 'wordsearch' || s.type === 'scramble' ? themeOf(s, index) : null;
  const title = theme === null ? undefined : (lists[theme]?.title ?? theme);
  return { section, index, label: puzzleLabel(spec, section, index), ...(title !== undefined && { title }), box };
}

/** The plan of the book's pages: every block and the final, even count. */
const planOf = (spec: BookSpec, trim: ReturnType<typeof getTrim>) =>
  planBook({
    sections: spec.sections.map((s) => ({ type: s.type, count: s.count, perPage: s.perPage, solutionsPerPage: spec.solutions.perPage })),
    frontMatter: spec.frontMatter,
    startOnRight: spec.startOnRight,
    solutions: spec.solutions.include,
    dividers: spec.dividerPages ?? false,
    trim,
    paper: spec.paper,
  });

/**
 * The puzzles of a maze section with the least room: its last (the longest label) and its
 * first, whose short label is set in larger type where a long one has to shrink.
 */
export const mazeProbes = (section: SectionSpec): number[] => [...new Set([0, section.count - 1])];

/** The largest maze a puzzle of section `s` of this book could be (`body`: its pages' room, the same on every page). */
function mazeRoom(spec: BookSpec, s: number, body: Box): { cols: number; rows: number } | null {
  const section = spec.sections[s]!;
  const box = puzzleCells(section.type, body, section.perPage, spec.largePrint)[0]!;
  let room: { cols: number; rows: number } | null = null;
  for (const i of mazeProbes(section)) {
    const fit = fitPuzzleSlot(spec, slot(spec, s, i, box, {}));
    if (!('largest' in fit) || !fit.largest || !('cols' in fit.largest)) return null;
    room = room ? { cols: Math.min(room.cols, fit.largest.cols), rows: Math.min(room.rows, fit.largest.rows) } : fit.largest;
  }
  return room;
}

/** `mazeRoom` for a book not yet laid out: what a changed setting would leave. */
function mazeRoomIn(spec: BookSpec, s: number): { cols: number; rows: number } | null {
  return mazeRoom(spec, s, bodyOf(spec));
}

/** The room on a page of a book not yet laid out (every page's body has one size). */
export function bodyOf(spec: BookSpec): Box {
  const pageCount = marginPageCount(planOf(spec, getTrim(spec.trim)).totalPages);
  const content = contentBox({ trim: getTrim(spec.trim), pageCount, pageNumber: 1, bleed: spec.bleed, profile: spec.margins });
  return spec.pageNumbers.show ? pageBody(content, spec.largePrint) : content;
}

/** The refusal of a hexagon or circular maze the page can't hold, at the size field, with only changes that work. */
function cellFitIssue(spec: BookSpec, failed: BookSlot, body: Box, error: string): BookIssue {
  const s = failed.section;
  const section = spec.sections[s] as MazeSectionSpec;
  const min = minSizeOf(section.cellStyle);
  const room = mazeRoom(spec, s, body);
  const limit = room && Math.min(room.cols, room.rows) >= min ? room : null;
  const { cols, rows } = sectionSize(section);
  const patched = (patch: Partial<MazeSectionSpec>, from: BookSpec = spec): BookSpec => ({ ...from, sections: from.sections.map((x, i) => (i === s ? ({ ...x, ...patch } as SectionSpec) : x)) });
  const refusal = cellRefusal(
    { cellStyle: section.cellStyle!, cols, rows, perPage: section.perPage, audience: section.audience },
    limit,
    (holdingSize) => {
      const holds = (next: BookSpec) => {
        const found = mazeRoomIn(next, s);
        if (!found || Math.min(found.cols, found.rows) < min) return false;
        return !holdingSize || (cols <= found.cols && rows <= found.rows);
      };
      const together = (changes: readonly CellChange[]) => {
        if (changes.includes('adults') && section.audience !== 'kids') return false;
        const counts = changes.includes('fewerPerPage') ? PUZZLES_PER_PAGE.filter((n) => n < section.perPage) : [section.perPage];
        const trims = changes.includes('largerPage') ? PAPERBACK_TRIMS.trims.filter((t) => trimArea(t.id) > trimArea(spec.trim)).map((t) => t.id) : [spec.trim];
        const audience = changes.includes('adults') ? ('adults' as const) : section.audience;
        return counts.some((perPage) => trims.some((trim) => holds(patched({ perPage, audience }, { ...spec, trim }))));
      };
      // Square cells would shrink a size they can't hold, so they must hold this one.
      const squares = mazeRoomIn(patched({ cellStyle: undefined, rings: undefined }), s);
      return {
        fewerPerPage: together(['fewerPerPage']),
        largerPage: together(['largerPage']),
        adults: together(['adults']),
        squares: squares !== null && section.size.cols <= squares.cols && section.size.rows <= squares.rows,
        together,
      };
    },
    'trim size',
  );
  // No refusal means the size is within the room found: the failed puzzle's own reason stands.
  return { code: 'puzzles-dont-fit', severity: 'error', section: s, path: `sections[${s}].size`, message: `${sectionName(spec, s)}: ${refusal ?? error}` };
}

const trimArea = (id: string) => getTrim(id).width * getTrim(id).height;

/** Which single change would give section `s` room for its shape. */
function shapeFixes(spec: BookSpec, s: number): ShapeFixes {
  const section = spec.sections[s] as MazeSectionSpec;
  const holds = (next: BookSpec) => {
    const room = mazeRoomIn(next, s);
    return room !== null && Math.min(room.cols, room.rows) >= MAZE_SHAPE_MIN[section.shape!];
  };
  const patched = (patch: Partial<MazeSectionSpec>): BookSpec => ({ ...spec, sections: spec.sections.map((x, i) => (i === s ? ({ ...x, ...patch } as SectionSpec) : x)) });
  return {
    fewerPerPage: PUZZLES_PER_PAGE.some((perPage) => perPage < section.perPage && holds(patched({ perPage }))),
    largerPage: PAPERBACK_TRIMS.trims.some((t) => trimArea(t.id) > trimArea(spec.trim) && holds({ ...spec, trim: t.id })),
    adults: section.audience === 'kids' && holds(patched({ audience: 'adults' })),
  };
}

/**
 * Maze sections with a shape that can't be drawn: hexagon or circular cells with any, and sizes that
 * can't show it; with the pages, one the page can't hold says so.
 */
export function mazeShapeIssues(spec: BookSpec, pages: readonly BookPage[] = []): BookIssue[] {
  return spec.sections.flatMap((s, section): BookIssue[] => {
    if (s.type !== 'maze' || !s.shape) return [];
    if (s.cellStyle) return [{ code: 'maze-cells', severity: 'error', section, path: `sections[${section}].cellStyle`, message: `${sectionName(spec, section)}: ${cellShapeRefusal(s.cellStyle)}` }];
    // Every page's body has the same size (the sides only swap the margins).
    const largest = pages[0] ? mazeRoom(spec, section, pages[0].body) : null;
    const problem = largest
      ? shapeRefusal({ shape: s.shape, ...s.size, perPage: s.perPage }, largest, () => shapeFixes(spec, section), 'trim size')
      : shapeSizeProblem(s.shape, s.size);
    return problem ? [{ code: 'maze-shape', severity: 'error', section, path: `sections[${section}].size`, message: `${sectionName(spec, section)}: ${problem}` }] : [];
  });
}

/** Problems with word search sections' word lists, as issues naming the section and the setting to change. */
export function wordSourceIssues(spec: BookSpec, lists: WordLists): BookIssue[] {
  return spec.sections.flatMap((s, section): BookIssue[] => {
    if (s.type === 'crossword') {
      const { errors } = crosswordList(s, spec.largePrint);
      if (errors.length === 0) return [];
      return [{ code: 'word-list-invalid', severity: 'error', section, path: `sections[${section}].entries`, message: `${sectionName(spec, section)}: ${errors.slice(0, 3).join(' ')}${errors.length > 3 ? ` And ${errors.length - 3} more.` : ''}` }];
    }
    if (s.type !== 'wordsearch' && s.type !== 'scramble') return [];
    const name = sectionName(spec, section);
    const path = `sections[${section}]`;
    const found = s.type === 'scramble' ? scrambleProblems(s, lists, spec.largePrint) : wordSourceProblems(s, lists, spec.largePrint);
    const grid = (s as WordSearchSectionSpec).gridSize;
    const shape = (s as WordSearchSectionSpec).shape;
    return found.map((p): BookIssue => {
      if (p.code === 'clue-themes') {
        return { code: 'clue-invalid', severity: 'error', section, path: `${path}.hint`, message: `${name}: clues are for your own words: the ready theme lists have none. Choose your own list or another hint.` };
      }
      const base = { code: p.code, severity: 'error' as const, section };
      switch (p.code) {
        case 'word-list-missing':
          return { ...base, path: `${path}.words.themes`, message: `${name}: the word list “${p.theme}” isn’t available. Choose another theme.` };
        case 'word-list-too-short': {
          const list = p.theme === null ? 'Your word list' : `The “${lists[p.theme]!.title}” list`;
          const has = `${p.words} words${p.fitting ? ` that fit a ${grid} × ${grid}${shape ? ` ${shape}` : ''} grid` : ''}`;
          const least = s.type === 'scramble' ? BOOK_LIMITS.scrambleWords.min : BOOK_LIMITS.words.min;
          const fix =
            p.words >= least
              ? `Choose ${p.words} or fewer words per puzzle.`
              : s.wordsPerPuzzle === least
                ? `Add words until the list has ${least}.`
                : `Add words until the list has ${s.wordsPerPuzzle}, or until it has at least ${least} and then choose that many or fewer words per puzzle.`;
          return { ...base, path: `${path}.${p.words >= least ? 'wordsPerPuzzle' : 'words.list'}`, message: `${name}: ${list} has ${has}; each puzzle needs ${s.wordsPerPuzzle}. ${fix}` };
        }
        case 'word-list-invalid': {
          // The engine quotes the word whole; cut long ones.
          const listed = s.words.source === 'custom' ? s.words.list.map((w) => w.trim()) : [];
          const message = listed.reduce((text, word) => (word.length > QUOTE_MAX ? text.split(word).join(shortQuote(word)) : text), p.message);
          return { ...base, path: `${path}.words.list`, message: `${name}: ${message}` };
        }
        case 'message-invalid':
          return { ...base, path: `${path}.messages`, message: `${name}: hidden message ${p.line}: ${p.message.replace(/^The hidden message /, 'it ').replace(/"([^"]*)"/g, '“$1”')}` };
        case 'message-too-long':
          return {
            ...base,
            path: `${path}.messages`,
            message: `${name}: hidden message ${p.line} has ${p.letters} letters, but every puzzle in this section can only promise ${p.room} (its cells less its longest words). Shorten it, use a larger grid or fewer words per puzzle.`,
          };
        case 'clue-missing':
          return { ...base, path: `${path}.clues`, message: `${name}: ${missingClues(p.words)}` };
        case 'clue-invalid':
          return { ...base, path: `${path}.clues`, message: `${name}: ${p.message}` };
        case 'word-too-long':
          return {
            ...base,
            path: `${path}.gridSize`,
            message: p.shape
              ? `${name}: “${shortQuote(p.word)}” has ${p.letters} letters, too long for a ${grid} × ${grid} ${p.shape} grid, whose longest line holds ${p.longest}. Choose a larger grid, shorten the word or choose the square shape.`
              : `${name}: “${shortQuote(p.word)}” has ${p.letters} letters, too long for a ${grid} × ${grid} grid. Choose a grid of at least ${p.letters}.`,
          };
        case 'shape-too-small':
          return { ...base, path: `${path}.gridSize`, message: `${name}: the ${p.shape} shape needs a grid of at least ${p.min} × ${p.min}. Choose a larger grid size or the square shape.` };
      }
    });
  });
}

/** A listed word inside a hidden message: the book still exports, and the seller is told first. */
function messageClashNotes(spec: BookSpec, lists: WordLists): BookIssue[] {
  return spec.sections.flatMap((s, section) => {
    if (s.type !== 'wordsearch') return [];
    return messageClashes(s, lists).map(({ line, words }): BookIssue => {
      const named = words.slice(0, 3).map((w) => `“${shortQuote(w.trim())}”`).join(', ');
      const more = words.length > 3 ? ` and ${words.length - 3} more` : '';
      return {
        code: 'message-clash',
        severity: 'note',
        section,
        path: `sections[${section}].messages`,
        message: `${sectionName(spec, section)}: ${named}${more} also ${words.length === 1 ? 'reads' : 'read'} inside hidden message ${line}, forwards or backwards. A puzzle using ${words.length === 1 ? 'it' : 'one'} has it twice, and solvers may find it in the message instead.`,
      };
    });
  });
}

/**
 * A word scramble list with fewer words than its puzzles take between them: words come
 * again, and with very few, whole puzzles may be alike. The book still exports.
 */
function repeatNotes(spec: BookSpec, lists: WordLists): BookIssue[] {
  return spec.sections.flatMap((s, section): BookIssue[] => {
    if (s.type !== 'scramble') return [];
    const themes = s.words.source === 'themes' ? s.words.themes.length : 1;
    for (let t = 0; t < themes; t++) {
      const pool = usablePool(s, t, lists);
      const puzzles = Math.ceil((s.count - t) / themes);
      const places = puzzles * s.wordsPerPuzzle;
      if (!pool || pool.length < s.wordsPerPuzzle || places <= pool.length) continue;
      const theme = themeOf(s, t);
      const list = theme === null ? 'your list' : `the “${lists[theme]!.title}” list`;
      const alike = mayBeAlike(pool, s.wordsPerPuzzle, puzzles) ? ' With so few words, some puzzles may come out exactly alike.' : '';
      return [{
        code: 'words-repeat',
        severity: 'note',
        section,
        path: `sections[${section}].words${theme === null ? '.list' : '.themes'}`,
        message: `${sectionName(spec, section)}: ${list} has ${pool.length} words for ${places} places, so words come again in later puzzles. No puzzle has a word twice.${alike}`,
      }];
    }
    return [];
  });
}

/** Whether `puzzles` draws of `count` words are likely to give one puzzle twice (the birthday bound). */
function mayBeAlike(pool: readonly string[], count: number, puzzles: number): boolean {
  const orders = pool.map((word) => Math.max(1, orderCount(normalizeWord(word).word) - 1)).sort((a, b) => a - b);
  let possible = 1;
  for (let i = 0; i < count && possible < puzzles * puzzles; i++) possible *= (pool.length - i) * orders[i]!;
  return possible < puzzles * puzzles;
}

/** Clues that will not be printed: theme sections, and lines for words that are not listed. */
function clueNotes(spec: BookSpec): BookIssue[] {
  return spec.sections.flatMap((s, section): BookIssue[] => {
    if (s.type !== 'wordsearch' || !s.clues) return [];
    const name = sectionName(spec, section);
    const base = { severity: 'note' as const, section, path: `sections[${section}].clues` };
    if (s.words.source !== 'custom') return [{ ...base, code: 'clues-ignored', message: `${name}: the ready theme lists have no clues, so these puzzles print their word lists. Use your own list for clue mode.` }];
    const { unused } = checkClues(s.words.list, s.clues, spec.largePrint);
    if (unused.length === 0) return [];
    const named = unused.slice(0, 3).map((w) => `“${w}”`).join(', ');
    const more = unused.length > 3 ? ` and ${unused.length - 3} more` : '';
    return [{ ...base, code: 'clue-unused', message: `${name}: the clues for ${named}${more} are not used: those words are not in the list.` }];
  });
}

/** The message as it is printed (some punctuation is written as the fonts have it); as typed if it can't be read. */
function printed(message: string): string {
  try {
    return normalizeMessage(message).display;
  } catch {
    return message;
  }
}

/** Text the seller typed that the book draws, checked against the PDF fonts' characters. */
function characterIssues(spec: BookSpec): BookIssue[] {
  const fields = new Map<string, { name: string; text: string }>();
  if (spec.frontMatter.title || spec.frontMatter.copyright) {
    fields.set('title', { name: 'The title', text: spec.title });
    fields.set('author', { name: 'The author', text: spec.author });
  }
  if (spec.frontMatter.title) fields.set('subtitle', { name: 'The subtitle', text: spec.subtitle });
  // Placeholders are filled in, not printed.
  if (spec.frontMatter.copyright) fields.set('copyrightText', { name: 'The copyright text', text: spec.copyrightText.replace(/\{(year|title|author)\}/g, '') });
  if (spec.numbering === 'per-section') spec.sections.forEach((s, i) => fields.set(`sections[${i}].title`, { name: `${sectionName(spec, i)}: the title`, text: s.title }));
  if (spec.dividerPages) {
    spec.sections.forEach((s, i) => {
      fields.set(`sections[${i}].title`, { name: `${sectionName(spec, i)}: the title`, text: s.title });
      fields.set(`sections[${i}].dividerLine`, { name: `${sectionName(spec, i)}: the line on its title page`, text: (s.dividerLine ?? '').replace(/\s+/g, ' ') });
    });
  }
  // Hidden messages are printed under their puzzles and solutions.
  spec.sections.forEach((s, i) => {
    if (s.type === 'wordsearch' && s.messages) fields.set(`sections[${i}].messages`, { name: `${sectionName(spec, i)}: a hidden message`, text: s.messages.map(printed).join(' ') });
  });
  // The seller's own words are printed in the word banks.
  const words = spec.sections.flatMap((s, i): BookIssue[] => {
    if ((s.type !== 'wordsearch' && s.type !== 'scramble') || s.words.source !== 'custom') return [];
    const typed = s.words.list.map((w) => w.trim()).join(' ');
    // A scramble's answers are printed in capitals too.
    const message = characterProblem(`${sectionName(spec, i)}: your word list`, s.type === 'scramble' ? `${typed} ${typed.toUpperCase()}` : typed, spec.largePrint, 'the book’s fonts');
    return message ? [{ code: 'unsupported-character', severity: 'error', path: `sections[${i}].words.list`, message }] : [];
  });
  const typed = [...fields].flatMap(([path, { name, text }]): BookIssue[] => {
    const ch = unsupportedCharacter(text);
    if (ch === null) return [];
    return [{ code: 'unsupported-character', severity: 'error', path, message: `${name} has “${ch}”, which the book’s fonts can’t print. Use Latin letters, digits and common punctuation.` }];
  });
  return [...typed, ...words];
}

/** The front matter pages laid out in their bodies: anything that can't fit at its smallest size. */
function frontMatterIssues(spec: BookSpec, pages: readonly BookPage[], year: number): BookIssue[] {
  const where = `in ${bookSizePhrase(spec)}`;
  const answerStyle = spec.sections.find((s) => s.type === 'wordsearch')?.answerStyle ?? DEFAULT_ANSWER_STYLE;
  return pages.flatMap((page): BookIssue[] => {
    let result: PageDrawingResult | null = null;
    if (page.kind === 'title') result = layoutTitlePage(spec, page.body, where);
    else if (page.kind === 'copyright') result = layoutCopyrightPage(spec, page.body, year, where);
    else if (page.kind === 'belongs-to') result = layoutBelongsToPage(page.body, spec.largePrint, where);
    else if (page.kind === 'how-to-play') result = layoutHowToPlayPage(page.type!, page.body, { largePrint: spec.largePrint, answerStyle, sudokuSizes: bookSudokuSizes(spec), solutions: spec.solutions.include, clues: bookClueMode(spec.sections) }, where);
    else if (page.kind === 'divider') result = layoutDividerPage(dividerText(spec, page.section!), page.body, spec.largePrint, where);
    if (!result || result.ok) return [];
    const section = page.kind === 'divider' ? page.section! : null;
    const path = section === null ? result.path : `sections[${section}].${result.path}`;
    const message = section === null ? result.error : `${sectionName(spec, section)}: ${result.error}`;
    return [{ code: 'front-matter-doesnt-fit', severity: 'error', path, message, ...(section !== null && { section }) }];
  });
}

/** Every puzzle and solution checked in its slot; one issue per section and kind of page, with a fix. */
function fitIssues(spec: BookSpec, pages: readonly BookPage[], lists: WordLists, crosswords: BookCrosswords): BookIssue[] {
  const issues: BookIssue[] = [];
  const where = bookSizePhrase(spec);
  const failedPuzzle = new Set<number>();
  const failedSolution = new Set<number>();
  for (const page of pages) {
    for (const s of page.slots) {
      // A word scramble's fit is measured over its whole list, and a number fill-in's from its grid
      // size: only the puzzles that can differ are checked.
      const section = spec.sections[s.section]!;
      const probes = section.type === 'scramble' ? scrambleProbes(section) : section.type === 'fillin' ? mazeProbes(section) : null;
      if (probes && !probes.includes(s.index) && !(page.kind === 'solutions' && s.index < spec.solutions.perPage)) continue;
      if (page.kind === 'puzzles' && !failedPuzzle.has(s.section)) {
        const cases = worstCases(spec, s, lists, crosswords);
        const fail = cases?.map((c) => fitPuzzleSlot(spec, s, c)).find((f) => !f.ok);
        if (fail && !fail.ok) {
          failedPuzzle.add(s.section);
          const issue = section.type === 'scramble' ? scrambleFitIssue(spec, s.section, where, lists) : puzzleFitIssue(spec, s, page.body, where, fail.error, lists, crosswords);
          issues.push(withMessageAdvice(issue, spec, s));
        }
      } else if (page.kind === 'solutions' && !failedSolution.has(s.section)) {
        const fit = fitSolutionSlot(spec, s, lists, crosswords[s.section]?.[s.index]);
        if (!fit.ok) {
          failedSolution.add(s.section);
          issues.push(withMessageAdvice(solutionFitIssue(spec, s, page.body, where, fit.error, lists, crosswords), spec, s));
        }
      }
    }
  }
  return issues;
}

/** A section with hidden messages or clues can also make room by shortening them. */
function withMessageAdvice(issue: BookIssue, spec: BookSpec, { section }: BookSlot): BookIssue {
  const s = spec.sections[section]!;
  if (s.type !== 'wordsearch') return issue;
  const advice = [s.messages && 'The hidden message takes room too: a shorter one helps.', cluesOf(s) && !/clues/i.test(issue.message) && 'The clues take room too: shorter clues or fewer words per puzzle help.'].filter(Boolean);
  return advice.length > 0 ? { ...issue, message: [issue.message, ...advice].join(' ') } : issue;
}

/** What to add to an issue that only the section title pages cause, by its code. */
const BLAMED: Partial<Record<BookIssueCode, string>> = {
  'puzzles-dont-fit': 'The section title pages add pages, which widens the gutter. Choose a smaller setting or turn section title pages off.',
  'solutions-dont-fit': 'The section title pages add pages, which widens the gutter. Choose a smaller setting or turn section title pages off.',
  'page-count-too-high': 'The section title pages count towards it: remove some puzzles or turn section title pages off.',
};

/** Says so when the book has no such issue without its section title pages. */
function blameDividers(spec: BookSpec, issues: readonly BookIssue[], context: LayoutContext): BookIssue[] {
  const without = layoutBook({ ...spec, dividerPages: undefined }, context).issues;
  return issues.map((issue) =>
    !BLAMED[issue.code] || without.some((i) => i.code === issue.code && i.section === issue.section)
      ? issue
      : { ...issue, message: `${issue.message} ${BLAMED[issue.code]}` },
  );
}

function puzzleFitIssue(spec: BookSpec, failed: BookSlot, body: Box, where: string, error: string, lists: WordLists, crosswords: BookCrosswords = []): BookIssue {
  const section = spec.sections[failed.section]!;
  const name = sectionName(spec, failed.section);
  if (section.type === 'crossword') return crosswordFitIssue(spec, failed.section, where, crosswords);
  const base = { code: 'puzzles-dont-fit' as const, severity: 'error' as const, section: failed.section };
  const at = `sections[${failed.section}]`;
  if (section.type === 'maze' && section.cellStyle) return cellFitIssue(spec, failed, body, error);
  // Another count that fits, checked for every puzzle whose fit can differ, not just the one that
  // failed: a later number can make a longer heading, and more pages can widen the gutter.
  const indices = section.type === 'fillin' || section.type === 'maze' ? mazeProbes(section) : Array.from({ length: section.count }, (_, i) => i);
  const fits = PUZZLES_PER_PAGE.filter((n) => {
    const trial = { ...spec, sections: spec.sections.map((s, i) => (i === failed.section ? { ...s, perPage: n } : s)) };
    const box = puzzleCells(section.type, bodyOf(trial), n, spec.largePrint)[0]!;
    return indices.every((index) => {
      const at = slot(trial, failed.section, index, box, lists);
      return (worstCases(trial, at, lists) ?? [{}]).every((c) => fitPuzzleSlot(trial, at, c).ok);
    });
  });
  if (fits.length > 0) {
    return { ...base, path: `${at}.perPage`, message: `${name}: ${section.perPage} per page doesn’t fit ${where}; choose ${orList(fits)}.` };
  }
  const largest = (() => {
    const fit = fitPuzzleSlot(spec, failed, worstCases(spec, failed, lists)?.[0] ?? {});
    return 'largest' in fit ? fit.largest : null;
  })();
  if (section.type === 'fillin') return fillinFitIssue(spec, failed.section, where, error);
  const shape = section.type === 'sudoku' || section.type === 'scramble' ? undefined : section.shape;
  const smallest = section.type === 'maze' ? (shape ? MAZE_SHAPE_MIN[shape] : MAZE_LIMITS.minSize) : shape ? SHAPE_MIN_SIZE[shape] : MIN_GRID_SIZE;
  if (largest && Math.min(largest.cols, largest.rows) < smallest) {
    const what = section.type === 'maze' ? (shape ? `${shape} maze` : 'maze') : shape ? `${shape} grid` : 'grid';
    if (section.type === 'wordsearch' && cluesOf(section)) {
      return { ...base, path: `${at}.clues`, message: `${name}: with these clues even the smallest grid, ${smallest} × ${smallest}, doesn’t fit ${where} at ${section.perPage} per page. Shorten the clues, use fewer words per puzzle or choose a larger trim size.` };
    }
    return { ...base, path: `${at}.${section.type === 'maze' ? 'size' : 'gridSize'}`, message: `${name}: even the smallest ${what}, ${smallest} × ${smallest}, doesn’t fit ${where} at ${section.perPage} per page. Choose a larger trim size${shape ? ` or the ${section.type === 'maze' ? 'rectangle' : 'square shape'}` : ''}.` };
  }
  if (section.type === 'maze' && largest) {
    const { cols, rows } = section.size;
    return { ...base, path: `${at}.size`, message: `${name}: a ${cols} × ${rows} maze doesn’t fit ${where} at ${section.perPage} per page; choose at most ${largest.cols} × ${largest.rows} squares.` };
  }
  if (section.type === 'wordsearch' && largest) {
    const n = Math.min(largest.cols, largest.rows);
    const g = section.gridSize;
    return { ...base, path: `${at}.gridSize`, message: `${name}: a ${g} × ${g} grid doesn’t fit ${where} at ${section.perPage} per page; choose a grid of at most ${n} × ${n}.` };
  }
  return { ...base, path: at, message: `${name}: ${error}` };
}

/** What makes room for a word scramble's answers at one solution a page, each way checked; '' when neither does. */
function scrambleAnswerAdvice(spec: BookSpec, s: number, lists: WordLists): string {
  const section = spec.sections[s] as ScrambleSectionSpec;
  const fitsOne = (book: BookSpec) => {
    const own = book.sections[s] as ScrambleSectionSpec;
    const body = bodyOf({ ...book, solutions: { ...book.solutions, perPage: SOLUTIONS_PER_PAGE.min } });
    const area = s === 0 ? layoutSolutionsHeading(body, book.largePrint).area : body;
    const box = thumbnailBoxes(area, SOLUTIONS_PER_PAGE.min, { largePrint: book.largePrint })[0]!;
    return scrambleProbes(own).every((index) => fitSolutionSlot(book, { ...slot(book, s, index, box, lists) }, lists).ok);
  };
  const fewer = { ...spec, sections: spec.sections.map((x, i) => (i === s ? ({ ...section, wordsPerPuzzle: BOOK_LIMITS.scrambleWords.min } as SectionSpec) : x)) };
  const ways = [
    ...(section.wordsPerPuzzle > BOOK_LIMITS.scrambleWords.min && fitsOne(fewer) ? ['fewer words per puzzle'] : []),
    ...(PAPERBACK_TRIMS.trims.some((t) => trimArea(t.id) > trimArea(spec.trim) && fitsOne({ ...spec, trim: t.id })) ? ['a larger trim size'] : []),
  ];
  return ways.length > 0 ? `Choose ${ways.join(' or ')}, or turn solutions off.` : 'Turn solutions off.';
}

/** Section `s` with another setting. */
const patchSection = (spec: BookSpec, s: number, patch: object): BookSpec => ({ ...spec, sections: spec.sections.map((x, i) => (i === s ? ({ ...x, ...patch } as SectionSpec) : x)) });

/** Whether every made puzzle of crossword section `s` fits its cell, with these clues. */
function crosswordsHold(spec: BookSpec, s: number, crosswords: BookCrosswords, clues?: ClueMap): boolean {
  const section = spec.sections[s] as CrosswordSectionSpec;
  const box = puzzleCells('crossword', bodyOf(spec), section.perPage, spec.largePrint)[0]!;
  const own = clues ?? crosswordList(section, spec.largePrint).clues;
  return (crosswords[s] ?? []).every((result, i) => !result || fitCrosswordSlot(box, result, own, { largePrint: spec.largePrint, label: puzzleLabel(spec, s, i), compact: section.perPage > 1 }).ok);
}

/** What makes room for a crossword section's solutions at one a page, checked on its grids. */
function crosswordAnswerAdvice(spec: BookSpec, s: number, crosswords: BookCrosswords): string {
  const fitsOne = (book: BookSpec) => {
    const body = bodyOf({ ...book, solutions: { ...book.solutions, perPage: SOLUTIONS_PER_PAGE.min } });
    const area = s === 0 ? layoutSolutionsHeading(body, book.largePrint).area : body;
    const box = thumbnailBoxes(area, SOLUTIONS_PER_PAGE.min, { largePrint: book.largePrint })[0]!;
    return (crosswords[s] ?? []).every((result, i) => !result || fitSolutionSlot(book, slot(book, s, i, box, {}), {}, result).ok);
  };
  const larger = PAPERBACK_TRIMS.trims.some((t) => trimArea(t.id) > trimArea(spec.trim) && fitsOne({ ...spec, trim: t.id }));
  return larger ? 'Choose a larger trim size, or turn solutions off.' : 'Turn solutions off.';
}

/**
 * Why a crossword section's puzzles don't fit, naming only page settings that were checked on
 * these puzzles. New words make new grids, so what to type is a direction, not a promise.
 */
function crosswordFitIssue(spec: BookSpec, s: number, where: string, crosswords: BookCrosswords): BookIssue {
  const section = spec.sections[s] as CrosswordSectionSpec;
  const bigger = PAPERBACK_TRIMS.trims.filter((t) => trimArea(t.id) > trimArea(spec.trim)).map((t) => t.id);
  const changes: { name: string; apply: (from: BookSpec) => BookSpec[] }[] = [
    ...(section.perPage > 1 ? [{ name: '1 puzzle per page', apply: (from: BookSpec) => [patchSection(from, s, { perPage: 1 })] }] : []),
    ...(bigger.length > 0 ? [{ name: 'a larger trim size', apply: (from: BookSpec) => bigger.map((trim) => ({ ...from, trim })) }] : []),
    ...(spec.largePrint ? [{ name: 'large print off', apply: (from: BookSpec) => [{ ...from, largePrint: false }] }] : []),
  ];
  const holds = (next: BookSpec) => crosswordsHold(next, s, crosswords);
  const single = changes.filter((c) => c.apply(spec).some(holds)).map((c) => c.name);
  let advice = single.length > 0 ? `Choose ${single.length > 1 ? `${single.slice(0, -1).join(', ')}, or ${single.at(-1)}` : single[0]}.` : null;
  for (const chosen of advice ? [] : subsets(changes)) {
    if (chosen.length > 1 && chosen.reduce((all, c) => all.flatMap((b) => c.apply(b)), [spec]).some(holds)) {
      advice = `Choose ${chosen.map((c) => c.name).join(' and ')}.`;
      break;
    }
  }
  // No page setting holds them: the list has to give.
  advice ??= crosswordsHold(spec, s, crosswords, {}) ? 'Shorten the clues.' : 'Use fewer words per puzzle, or shorter words.';
  const field = single[0] === '1 puzzle per page' ? 'perPage' : single.length > 0 ? 'entries' : 'wordsPerPuzzle';
  return { code: 'puzzles-dont-fit', severity: 'error', section: s, path: `sections[${s}].${field}`, message: `${sectionName(spec, s)}: these puzzles and their clues don’t fit ${where} at ${section.perPage} per page. ${advice}` };
}

/** Words named at once. */
const NAMED_UNPLACED = 6;

/**
 * The words of crossword sections that found no crossing, until the seller leaves them out
 * (then a note names them), and puzzles with too few words to be puzzles.
 */
function crosswordIssues(spec: BookSpec, crosswords: BookCrosswords): BookIssue[] {
  return spec.sections.flatMap((section, s): BookIssue[] => {
    if (section.type !== 'crossword' || !crosswords[s]) return [];
    const accepted = new Set(section.leftOut ?? []);
    const open = new Map<string, string>();
    const left = new Map<string, string>();
    const places: string[] = [];
    const thin: number[] = [];
    crosswords[s]!.forEach((result, i) => {
      if (!result) return;
      for (const { word, display } of result.unplaced) (accepted.has(word) ? left : open).set(word, display);
      if (result.unplaced.length > 0) places.push(puzzleLabel(spec, s, i));
      if (result.entries.length < CROSSWORD_LIMITS.minWords) thin.push(i);
    });
    const name = sectionName(spec, s);
    const named = (words: Map<string, string>) => {
      const all = [...words.values()].map((w) => `“${shortQuote(w)}”`);
      return all.length > NAMED_UNPLACED ? `${all.slice(0, NAMED_UNPLACED).join(', ')} and ${all.length - NAMED_UNPLACED} more` : all.join(', ');
    };
    const at = places.length > NAMED_UNPLACED ? `${places.slice(0, NAMED_UNPLACED).join(', ')} and ${places.length - NAMED_UNPLACED} more` : places.join(', ');
    const base = { section: s, path: `sections[${s}].entries` };
    const out: BookIssue[] = [];
    if (thin.length > 0) {
      out.push({ ...base, code: 'crossword-thin', severity: 'error', message: `${name}: ${puzzleLabel(spec, s, thin[0]!)} has too few words that cross (a puzzle takes at least ${CROSSWORD_LIMITS.minWords}). Change the words so that they share letters.` });
    }
    if (open.size > 0) {
      out.push({ ...base, code: 'crossword-unplaced', severity: 'error', words: [...open.keys()], message: `${name}: ${named(open)} found no crossing (${at}). Choose “Leave them out” to print without them there, or change those words.` });
    } else if (left.size > 0) {
      out.push({ ...base, code: 'crossword-left-out', severity: 'note', message: `${name}: left out where they found no crossing (${at}): ${named(left)}.` });
    }
    return out;
  });
}

/** "a grid of 13 × 13 or smaller", and no "or smaller" for the smallest grid there is. */
const gridChoice = (size: number) => (size === FILLIN_SIZES[0] ? `a ${size} × ${size} grid` : `a grid of ${size} × ${size} or smaller`);

/** What makes room for a number fill-in's solutions at one a page, each way checked. */
function fillinAnswerAdvice(spec: BookSpec, s: number): string {
  const section = spec.sections[s] as FillinSectionSpec;
  const fitsOne = (book: BookSpec) => {
    const one = { ...book, solutions: { ...book.solutions, perPage: SOLUTIONS_PER_PAGE.min } };
    const body = bodyOf(one);
    const area = s === 0 ? layoutSolutionsHeading(body, book.largePrint).area : body;
    const box = thumbnailBoxes(area, SOLUTIONS_PER_PAGE.min, { largePrint: book.largePrint })[0]!;
    return mazeProbes(one.sections[s]!).every((index) => fitSolutionSlot(one, slot(one, s, index, box, {})).ok);
  };
  const smaller = [...FILLIN_SIZES].reverse().find((size) => size < section.size && fitsOne(withSize(spec, s, size)));
  const ways = [
    ...(smaller ? [gridChoice(smaller)] : []),
    ...(PAPERBACK_TRIMS.trims.some((t) => trimArea(t.id) > trimArea(spec.trim) && fitsOne({ ...spec, trim: t.id })) ? ['a larger trim size'] : []),
  ];
  return ways.length > 0 ? `Choose ${ways.join(' or ')}, or turn solutions off.` : 'Turn solutions off.';
}

const withSize = (spec: BookSpec, s: number, size: FillinSize): BookSpec => ({ ...spec, sections: spec.sections.map((x, i) => (i === s ? ({ ...x, size } as SectionSpec) : x)) });

/**
 * Why a number fill-in section's puzzles don't fit, naming only changes that were checked
 * against the same fit the PDF draws. Nothing is changed for the seller.
 */
function fillinFitIssue(spec: BookSpec, s: number, where: string, error: string): BookIssue {
  const section = spec.sections[s] as FillinSectionSpec;
  const holds = (next: BookSpec) => {
    const own = next.sections[s] as FillinSectionSpec;
    const box = puzzleCells('fillin', bodyOf(next), own.perPage, next.largePrint)[0]!;
    return mazeProbes(own).every((i) => fitPuzzleSlot(next, slot(next, s, i, box, {})).ok);
  };
  const patched = (patch: Partial<FillinSectionSpec>, from: BookSpec = spec): BookSpec => ({ ...from, sections: from.sections.map((x, i) => (i === s ? ({ ...x, ...patch } as SectionSpec) : x)) });
  const largestGrid = (from: BookSpec) => [...FILLIN_SIZES].reverse().find((size) => size <= section.size && holds(withSize(from, s, size)));
  const and = (parts: readonly string[]) => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]!);
  const bigger = PAPERBACK_TRIMS.trims.filter((t) => trimArea(t.id) > trimArea(spec.trim)).map((t) => t.id);
  const changes: { name: string; apply: (from: BookSpec) => BookSpec[] }[] = [
    ...(bigger.length > 0 ? [{ name: 'a larger trim size', apply: (from: BookSpec) => bigger.map((trim) => ({ ...from, trim })) }] : []),
    ...(spec.largePrint ? [{ name: 'large print off', apply: (from: BookSpec) => [{ ...from, largePrint: false }] }] : []),
    // A long section name heads every puzzle with per-section numbering.
    ...(spec.numbering === 'per-section' && section.title ? [{ name: 'a shorter section name', apply: (from: BookSpec) => [patched({ title: '' }, from)] }] : []),
  ];
  const name = sectionName(spec, s);
  const lead = `${name}: these puzzles don’t fit ${where} at ${section.perPage} per page.`;
  const issue = (field: string, advice: string): BookIssue => ({ code: 'puzzles-dont-fit', severity: 'error', section: s, path: `sections[${s}].${field}`, message: `${lead} ${advice}` });

  const counts = PUZZLES_PER_PAGE.filter((n) => n < section.perPage && holds(patched({ perPage: n })));
  const smaller = largestGrid(spec);
  const ways = [
    ...(counts.length > 0 ? [`${orList(counts)} per page`] : []),
    ...(smaller ? [gridChoice(smaller)] : []),
    ...changes.filter((c) => c.apply(spec).some(holds)).map((c) => c.name),
  ];
  if (ways.length > 0) return issue(counts.length > 0 ? 'perPage' : 'size', `Choose ${ways.length > 1 ? `${ways.slice(0, -1).join(', ')}, or ${ways.at(-1)}` : ways[0]}.`);

  // Several changes together, one puzzle a page.
  const single = patched({ perPage: 1 });
  const perPage = section.perPage > 1 ? ['1 puzzle per page'] : [];
  for (const chosen of subsets(changes)) {
    for (const next of chosen.reduce((all, c) => all.flatMap((b) => c.apply(b)), [single])) {
      const size = largestGrid(next);
      if (size === undefined) continue;
      return issue('size', `Choose ${and([...chosen.map((c) => c.name), ...(size < section.size ? [gridChoice(size)] : []), ...perPage])}.`);
    }
  }
  return issue('size', error);
}

/** The most words from `min` to `max` that `fits`, null when not even `min` do (fewer words always fit where more do). */
export function mostThatFit(min: number, max: number, fits: (count: number) => boolean): number | null {
  if (max < min || !fits(min)) return null;
  let low = min;
  let high = max;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (fits(middle)) low = middle;
    else high = middle - 1;
  }
  return low;
}

/** Every choice of some of `items`, the fewest first, the empty one included. */
const subsets = <T>(items: readonly T[]): T[][] => items.reduce<T[][]>((all, item) => [...all, ...all.map((chosen) => [...chosen, item])], [[]]).sort((a, b) => a.length - b.length);

/**
 * Why a word scramble section's puzzles don't fit, naming only changes that were checked
 * against the same fit the PDF draws. Nothing is changed for the seller.
 */
function scrambleFitIssue(spec: BookSpec, s: number, where: string, lists: WordLists): BookIssue {
  const section = spec.sections[s] as ScrambleSectionSpec;
  const { min } = BOOK_LIMITS.scrambleWords;
  const patched = (patch: Partial<ScrambleSectionSpec>, from: BookSpec): BookSpec => ({ ...from, sections: from.sections.map((x, i) => (i === s ? ({ ...x, ...patch } as SectionSpec) : x)) });
  const holds = (next: BookSpec) => {
    const own = next.sections[s] as ScrambleSectionSpec;
    const box = puzzleCells('scramble', bodyOf(next), own.perPage, next.largePrint)[0]!;
    return scrambleProbes(own).every((i) => {
      const probe = slot(next, s, i, box, lists);
      return (worstCases(next, probe, lists) ?? []).every((c) => fitPuzzleSlot(next, probe, c).ok);
    });
  };
  const mostWords = (from: BookSpec): number | null => mostThatFit(min, section.wordsPerPuzzle, (n) => holds(patched({ wordsPerPuzzle: n }, from)));
  // Only the larger sizes no other one is wider and taller than: what fits a smaller one fits them.
  const bigger = PAPERBACK_TRIMS.trims.filter((t) => trimArea(t.id) > trimArea(spec.trim));
  const larger = bigger.filter((t) => !bigger.some((o) => o !== t && o.width >= t.width && o.height >= t.height && trimArea(o.id) > trimArea(t.id))).map((t) => t.id);
  const changes: { name: string; apply: (from: BookSpec) => BookSpec[] }[] = [
    ...(larger.length > 0 ? [{ name: 'a larger trim size', apply: (from: BookSpec) => larger.map((trim) => ({ ...from, trim })) }] : []),
    ...(section.hint !== 'none' ? [{ name: 'no hint', apply: (from: BookSpec) => [patched({ hint: 'none' }, from)] }] : []),
    ...(spec.largePrint ? [{ name: 'large print off', apply: (from: BookSpec) => [{ ...from, largePrint: false }] }] : []),
  ];
  const name = sectionName(spec, s);
  const lead = `${name}: these puzzles don’t fit ${where} at ${section.perPage} per page.`;
  const issue = (field: string, advice?: string): BookIssue => ({ code: 'puzzles-dont-fit', severity: 'error', section: s, path: `sections[${s}].${field}`, message: advice ? `${lead} ${advice}` : lead });

  const counts = PUZZLES_PER_PAGE.filter((n) => n < section.perPage && holds(patched({ perPage: n }, spec)));
  const most = mostWords(spec);
  const ways = [
    ...(counts.length > 0 ? [`${orList(counts)} per page`] : []),
    ...(most !== null ? [`${most} or fewer words per puzzle`] : []),
    ...changes.filter((c) => c.apply(spec).some(holds)).map((c) => c.name),
  ];
  if (ways.length > 0) return issue(counts.length > 0 ? 'perPage' : 'wordsPerPuzzle', `Choose ${ways.length > 1 ? `${ways.slice(0, -1).join(', ')}, or ${ways.at(-1)}` : ways[0]}.`);

  // Several changes together, one puzzle a page.
  const single = patched({ perPage: 1 }, spec);
  const perPage = section.perPage > 1 ? ['1 puzzle per page'] : [];
  const and = (parts: readonly string[]) => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]!);
  for (const chosen of subsets(changes)) {
    const books = chosen.reduce((all, c) => all.flatMap((b) => c.apply(b)), [single]);
    for (const book of books) {
      const n = mostWords(book);
      if (n === null) continue;
      return issue('wordsPerPuzzle', `Choose ${and([...chosen.map((c) => c.name), ...(n < section.wordsPerPuzzle ? [`${n} or fewer words per puzzle`] : []), ...perPage])}.`);
    }
  }
  // Last, the longest of the seller's own words.
  if (section.words.source === 'custom') {
    const { list } = section.words;
    const longest = [...list].sort((a, b) => normalizeWord(b).word.length - normalizeWord(a).word.length);
    for (let k = 1; k <= 5 && list.length - k >= min; k++) {
      const gone = new Set(longest.slice(0, k));
      const n = mostWords(patched({ words: { source: 'custom', list: list.filter((w) => !gone.has(w)) }, wordsPerPuzzle: Math.min(section.wordsPerPuzzle, list.length - k) }, single));
      if (n === null) continue;
      const named = k > 2 ? `the ${k} longest words` : and(longest.slice(0, k).map((w) => `“${shortQuote(w)}”`));
      return issue('words.list', `Remove ${and([named])}${n < section.wordsPerPuzzle ? ` and choose ${n} words per puzzle` : ''}${perPage.length ? ` at 1 per page` : ''}.`);
    }
  }
  return issue('wordsPerPuzzle');
}

function solutionFitIssue(spec: BookSpec, failed: BookSlot, body: Box, where: string, error: string, lists: WordLists, crosswords: BookCrosswords = []): BookIssue {
  const name = sectionName(spec, failed.section);
  const { min, max } = SOLUTIONS_PER_PAGE;
  const fits: number[] = [];
  for (let n = min; n <= max; n++) {
    // With hidden messages: every message, in the room below the "Solutions" heading section 1 has.
    const s = spec.sections[failed.section]!;
    const messages = s.type === 'wordsearch' ? (s.messages?.length ?? 0) : 0;
    const clued = s.type === 'wordsearch' && cluesOf(s) !== null;
    const area = (messages > 0 || clued || s.type === 'scramble' || s.type === 'fillin' || s.type === 'crossword') && failed.section === 0 ? layoutSolutionsHeading(body, spec.largePrint).area : body;
    const box = thumbnailBoxes(area, n, { largePrint: spec.largePrint })[0]!;
    const indices = s.type === 'crossword' ? Array.from({ length: s.count }, (_, i) => i) : s.type === 'scramble' ? scrambleProbes(s) : s.type === 'fillin' ? mazeProbes(s) : messages > 0 ? Array.from({ length: messages }, (_, i) => i) : [failed.index];
    if (indices.every((index) => fitSolutionSlot(spec, { ...failed, index, box }, lists, crosswords[failed.section]?.[index]).ok)) fits.push(n);
  }
  const s = spec.sections[failed.section]!;
  // With clues and none that fit, the fit check's "fewer on each page" is no help: say what is.
  const why =
    s.type === 'scramble'
      ? scrambleAnswerAdvice(spec, failed.section, lists)
      : s.type === 'fillin'
        ? fillinAnswerAdvice(spec, failed.section)
        : s.type === 'crossword'
          ? crosswordAnswerAdvice(spec, failed.section, crosswords)
        : s.type === 'wordsearch' && cluesOf(s)
        ? 'Shorten the clues, use fewer words per puzzle or a smaller grid, or choose a larger trim size.'
        : error;
  const fix = fits.length > 0 ? `; choose ${choices(fits)}.` : spec.solutions.perPage === min ? `. ${why}` : `, nor do ${min}. ${why}`;
  return {
    code: 'solutions-dont-fit',
    severity: 'error',
    section: failed.section,
    path: 'solutions.perPage',
    message: `Solutions for ${name.replace(/^Section/, 'section')}: ${spec.solutions.perPage} per page don’t fit ${where}${fix}`,
  };
}

