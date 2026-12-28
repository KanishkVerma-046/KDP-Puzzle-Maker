import { thumbnailBoxes, type Box } from '@lib/pdf/fit';
import { FILLIN_SIZES, type FillinSize } from '@lib/puzzles/fillin/limits';
import { MAX_MAZE_SIZE } from '@lib/puzzles/maze/limits';
import { MAX_GRID_SIZE, MIN_GRID_SIZE } from '@lib/puzzles/wordsearch/limits';
import { minSizeOf } from '@lib/tools/maze';
import type { PuzzleKind } from '@lib/workers/protocol';
import { BOOK_DEFAULTS } from './defaults';
import { layoutSolutionsHeading } from './front-matter';
import { bodyOf, fitPuzzleSlot, fitSolutionSlot, layoutBook, mazeProbes, mostThatFit, puzzleCells, puzzleLabel, scrambleProbes, sectionSize, slot, worstCases, type BookCrosswords, type BookLayout, type BookSlot } from './layout';
import { BOOK_PLAN_LIMITS, PUZZLES_PER_PAGE, SOLUTIONS_PER_PAGE, type PuzzlesPerPage } from './plan';
import { wordPool, type WordLists } from './sections';
import { BOOK_LIMITS, defaultBookSpec, defaultSection, type BookSpec, type SectionSpec } from './spec';

/*
 * What the book builder may offer for a laid-out book: the puzzles per page, grid and
 * maze sizes, and solutions per page that pass the same fit checks the layout runs
 * (fitPuzzleSlot, fitSolutionSlot), so a choice the builder offers never comes back as a
 * "doesn't fit" issue. Sizes are checked against the puzzle and, while the book has
 * solutions, its thumbnail at one a page; the solutions per page offered then follow the
 * size. Tested against layoutBook in limits.test.ts.
 */

export interface SectionLimits {
  /** Puzzles per page that fit, at the section's size (or at any size, for sudoku). */
  perPage: PuzzlesPerPage[];
  /** Word search: the largest square grid at the section's per page count; null when none fits. */
  maxGrid: number | null;
  /** Maze: the largest size at the section's per page count; null when none fits. */
  maxMaze: { cols: number; rows: number } | null;
  /** Word scramble: the most words per puzzle at the section's per page count; null when none fit (and for other types). */
  maxWords: number | null;
  /** Number fill-in: the grid sizes that fit at the section's per page count. Absent for other types. */
  fillinSizes?: FillinSize[];
}

export interface BookLimits {
  /**
   * True while the fit checks can't run (text the fonts can't print): everything is
   * offered and the layout's own issue says what to fix.
   */
  unknown: boolean;
  sections: SectionLimits[];
  /** Solutions per page that every section's thumbnails fit. */
  solutionsPerPage: number[];
}

const ALL_SOLUTIONS = Array.from({ length: SOLUTIONS_PER_PAGE.max - SOLUTIONS_PER_PAGE.min + 1 }, (_, i) => SOLUTIONS_PER_PAGE.min + i);
const NO_LIMITS: SectionLimits = { perPage: [...PUZZLES_PER_PAGE], maxGrid: MAX_GRID_SIZE, maxMaze: { cols: MAX_MAZE_SIZE, rows: MAX_MAZE_SIZE }, maxWords: BOOK_LIMITS.scrambleWords.max, fillinSizes: [...FILLIN_SIZES] };

const withSection = (spec: BookSpec, s: number, patch: Partial<SectionSpec>): BookSpec => ({
  ...spec,
  sections: spec.sections.map((section, i) => (i === s ? ({ ...section, ...patch } as SectionSpec) : section)),
});

/**
 * The puzzles of a section whose fit can differ: each theme a word search rotates through
 * (its words and title), else the last puzzle (the longest label).
 */
function probeIndices(section: SectionSpec): number[] {
  if (section.type === 'wordsearch' && section.words.source === 'themes') {
    return Array.from({ length: Math.min(section.words.themes.length, section.count) }, (_, i) => i);
  }
  if (section.type === 'scramble') return scrambleProbes(section);
  // Every crossword has its own grid.
  if (section.type === 'crossword') return Array.from({ length: section.count }, (_, i) => i);
  return section.type === 'maze' || section.type === 'fillin' ? mazeProbes(section) : [section.count - 1];
}

/** Every probe puzzle of section `s` fits `box` (as the layout checks it); unknown word lists count as fitting. */
function puzzlesFit(spec: BookSpec, s: number, box: Box, lists: WordLists, crosswords?: BookCrosswords): boolean {
  return probeIndices(spec.sections[s]!).every((i) => {
    const probe = slot(spec, s, i, box, lists);
    return (worstCases(spec, probe, lists, crosswords) ?? [{}]).every((c) => fitPuzzleSlot(spec, probe, c).ok);
  });
}

/** The solution thumbnail box of section `s` at `n` a page: section 1's first page has the "Solutions" heading. */
function thumbnailBox(spec: BookSpec, s: number, body: Box, n: number): Box {
  const area = s === 0 ? layoutSolutionsHeading(body, spec.largePrint).area : body;
  return thumbnailBoxes(area, n, { largePrint: spec.largePrint })[0]!;
}

/** The section's longest solution label in `box`. */
const solutionProbe = (spec: BookSpec, s: number, box: Box): BookSlot => ({ section: s, index: spec.sections[s]!.count - 1, label: puzzleLabel(spec, s, spec.sections[s]!.count - 1), box });

type Largest = { cols: number; rows: number } | null;
const smaller = (a: Largest, b: Largest): Largest => (a && b ? { cols: Math.min(a.cols, b.cols), rows: Math.min(a.rows, b.rows) } : null);

/**
 * Whether a hexagon or circular section still fits with `n` solutions a page: the page count, and so the
 * margins, can change with `n`, and section 1's solutions use the heading page's boxes and
 * then the taller page's.
 */
function hexFitsAt(spec: BookSpec, s: number, n: number, lists: WordLists): boolean {
  const at: BookSpec = { ...spec, solutions: { ...spec.solutions, perPage: n } };
  const body = bodyOf(at);
  const section = spec.sections[s]!;
  const boxes = [thumbnailBox(at, s, body, n), ...(s === 0 && section.count > n ? [thumbnailBoxes(body, n, { largePrint: spec.largePrint })[0]!] : [])];
  return (
    boxes.every((box) => fitSolutionSlot(at, solutionProbe(at, s, box)).ok) &&
    puzzlesFit(at, s, puzzleCells(section.type, body, section.perPage, spec.largePrint)[0]!, lists)
  );
}

/** A maze section at `n` both ways: its squares or hexagons, or a circular maze's rings. */
const mazeOfSize = (section: SectionSpec, n: number): Partial<SectionSpec> =>
  section.type === 'maze' && section.cellStyle === 'circle' ? { rings: n } : { size: { cols: n, rows: n } };

/** The largest size of a word search or maze section in its cells (and thumbnails): each fit check's `largest` at the largest size. */
function largestSize(spec: BookSpec, s: number, body: Box, lists: WordLists): Largest {
  const section = spec.sections[s]!;
  const big = withSection(spec, s, section.type === 'maze' ? mazeOfSize(section, MAX_MAZE_SIZE) : { gridSize: MAX_GRID_SIZE });
  const cell = puzzleCells(section.type, body, section.perPage, spec.largePrint)[0]!;
  let largest: Largest = { cols: MAX_MAZE_SIZE, rows: MAX_MAZE_SIZE };
  for (const i of probeIndices(section)) {
    const probe = slot(big, s, i, cell, lists);
    for (const c of worstCases(big, probe, lists) ?? []) {
      const fit = fitPuzzleSlot(big, probe, c);
      largest = smaller(largest, 'largest' in fit && fit.largest ? { cols: fit.largest.cols, rows: fit.largest.rows } : null);
    }
  }
  if (spec.solutions.include) {
    // At one a page: the size leaves some solutions count that fits, and that list follows the size.
    const fit = fitSolutionSlot(big, solutionProbe(big, s, thumbnailBox(big, s, body, SOLUTIONS_PER_PAGE.min)));
    largest = smaller(largest, 'largest' in fit && fit.largest ? { cols: fit.largest.cols, rows: fit.largest.rows } : null);
    // A hexagon or circular maze can fit the heading page and not the wider, shorter cells after it.
    if (s === 0 && section.type === 'maze' && section.cellStyle && section.count > SOLUTIONS_PER_PAGE.min) {
      const later = fitSolutionSlot(big, solutionProbe(big, s, thumbnailBoxes(body, SOLUTIONS_PER_PAGE.min, { largePrint: spec.largePrint })[0]!));
      largest = smaller(largest, 'largest' in later && later.largest ? { cols: later.largest.cols, rows: later.largest.rows } : null);
    }
  }
  return largest;
}

const withoutExtras = (spec: BookSpec): BookSpec => ({
  ...spec,
  sections: spec.sections.map((s) => {
    if (s.type === 'scramble') return s.hint === 'clue' ? { ...s, hint: 'none' as const } : s;
    if (s.type !== 'wordsearch' || (!s.messages && !s.clues)) return s;
    const { messages: _, clues: __, ...rest } = s;
    return rest;
  }),
});

/** What the builder may offer for each setting the fit checks limit. */
export function bookLimits(layout: BookLayout, { wordLists = {} }: { wordLists?: WordLists } = {}): BookLimits {
  // Limits ignore hidden messages and clues, so auto-fit never changes a setting to make one
  // fit: the layout's own issue says what to change.
  const spec = withoutExtras(layout.spec);
  if (layout.issues.some((i) => i.code === 'unsupported-character')) {
    return { unknown: true, sections: spec.sections.map(() => NO_LIMITS), solutionsPerPage: ALL_SOLUTIONS };
  }
  // Every page's body has the same size (the sides only swap the margins).
  const body = layout.pages[0]!.body;

  const sections = spec.sections.map((section, s): SectionLimits => {
    /** The counts per page whose first cell fits the section's puzzles with `patch` applied. */
    const counts = (patch: Partial<SectionSpec>) =>
      PUZZLES_PER_PAGE.filter((n) => puzzlesFit(withSection(spec, s, { ...patch, perPage: n }), s, puzzleCells(section.type, body, n, spec.largePrint)[0]!, wordLists));
    if (section.type === 'sudoku') return { perPage: counts({}), maxGrid: null, maxMaze: null, maxWords: null };
    if (section.type === 'crossword') {
      const perPage = PUZZLES_PER_PAGE.filter((n) => puzzlesFit(withSection(spec, s, { perPage: n }), s, puzzleCells(section.type, body, n, spec.largePrint)[0]!, wordLists, layout.crosswords));
      return { perPage, maxGrid: null, maxMaze: null, maxWords: null };
    }
    if (section.type === 'fillin') {
      const box = puzzleCells(section.type, body, section.perPage, spec.largePrint)[0]!;
      // A size is offered when its puzzle fits, and, with solutions on, its thumbnail at one a page.
      const fillinSizes = FILLIN_SIZES.filter((size) => {
        const at = withSection(spec, s, { size });
        return puzzlesFit(at, s, box, wordLists) && (!spec.solutions.include || fitSolutionSlot(at, solutionProbe(at, s, thumbnailBox(at, s, body, SOLUTIONS_PER_PAGE.min))).ok);
      });
      return { perPage: counts({ size: FILLIN_SIZES[0] }), maxGrid: null, maxMaze: null, maxWords: null, fillinSizes };
    }
    const unloaded = (section.type === 'wordsearch' || section.type === 'scramble') && probeIndices(section).some((i) => worstCases(spec, slot(spec, s, i, body, wordLists), wordLists) === null);
    if (unloaded) return NO_LIMITS;
    if (section.type === 'scramble') {
      const { min, max } = BOOK_LIMITS.scrambleWords;
      const most = Math.min(max, ...probeIndices(section).map((i) => wordPool(section, i, wordLists)!.length));
      const box = puzzleCells(section.type, body, section.perPage, spec.largePrint)[0]!;
      const maxWords = mostThatFit(min, most, (n) => puzzlesFit(withSection(spec, s, { wordsPerPuzzle: n }), s, box, wordLists));
      return { perPage: counts({ wordsPerPuzzle: min }), maxGrid: null, maxMaze: null, maxWords };
    }
    const largest = largestSize(spec, s, body, wordLists);
    // A count is offered when the smallest size fits it: choosing it brings the size down to what fits.
    if (section.type === 'wordsearch') {
      const grid = largest ? Math.min(largest.cols, largest.rows) : null;
      return { perPage: counts({ gridSize: MIN_GRID_SIZE }), maxGrid: grid !== null && grid >= MIN_GRID_SIZE ? grid : null, maxMaze: null, maxWords: null };
    }
    const min = minSizeOf(section.cellStyle);
    const maxMaze = largest && largest.cols >= min && largest.rows >= min ? largest : null;
    return { perPage: counts(mazeOfSize(section, min)), maxGrid: null, maxMaze, maxWords: null };
  });

  const solutionsPerPage = ALL_SOLUTIONS.filter((n) =>
    spec.sections.every((section, s) => {
      // A hexagon or circular maze the page can't hold is refused at its size; it mustn't move the solutions.
      const max = sections[s]!.maxMaze;
      const size = section.type === 'maze' ? sectionSize(section) : null;
      if (section.type === 'maze' && section.cellStyle && (!max || size!.cols > max.cols || size!.rows > max.rows || !sections[s]!.perPage.includes(section.perPage))) return true;
      if (section.type === 'scramble') {
        const probe = solutionProbe(spec, s, thumbnailBox(spec, s, body, n));
        return scrambleProbes(section).every((index) => fitSolutionSlot(spec, { ...probe, index }, wordLists).ok);
      }
      if (section.type === 'crossword') {
        const box = thumbnailBox(spec, s, body, n);
        // Grids that don't fit even one a page are refused at the section; they mustn't move the others.
        const fitsAt = (at: Box) => (layout.crosswords?.[s] ?? []).every((result, index) => !result || fitSolutionSlot(spec, { ...solutionProbe(spec, s, at), index }, wordLists, result).ok);
        return fitsAt(box) || !fitsAt(thumbnailBox(spec, s, body, SOLUTIONS_PER_PAGE.min));
      }
      if (section.type === 'fillin') {
        // A grid too big for its puzzle page is about to shrink: the solutions are sized for the
        // grid it shrinks to, and a section no grid fits mustn't move them.
        const size = sections[s]!.fillinSizes!.filter((fits) => fits <= section.size).at(-1);
        if (size === undefined) return true;
        const at = withSection(spec, s, { size });
        return fitSolutionSlot(at, solutionProbe(at, s, thumbnailBox(at, s, body, n))).ok;
      }
      if (section.type !== 'maze' || !section.cellStyle) return fitSolutionSlot(spec, solutionProbe(spec, s, thumbnailBox(spec, s, body, n))).ok;
      return hexFitsAt(spec, s, n, wordLists);
    }),
  );
  return { unknown: false, sections, solutionsPerPage };
}

/**
 * Solutions per page for a new section of `type` with `count` puzzles on `trim`: the book
 * default, or the largest count below it that fits, as auto-fit leaves a new book of that
 * one section (tested). The page count planner starts its sections from it.
 */
export function defaultSolutionsPerPage(type: PuzzleKind, trim: string, count: number): number {
  const fallback = BOOK_DEFAULTS.solutionsPerPage;
  const puzzles = Math.min(Math.max(Math.trunc(count) || 1, 1), BOOK_PLAN_LIMITS.puzzlesPerSection);
  const spec: BookSpec = { ...defaultBookSpec(), trim, sections: [{ ...defaultSection(type), count: puzzles }] };
  const { unknown, solutionsPerPage: fits } = bookLimits(layoutBook(spec));
  if (unknown || fits.length === 0 || fits.includes(fallback)) return fallback;
  return [...fits].reverse().find((n) => n <= fallback) ?? fits[0]!;
}
