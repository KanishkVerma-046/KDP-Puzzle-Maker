import { mazePresetFor, type MazeDifficulty } from '@lib/puzzles/maze/presets';
import type { PuzzlesPerPage } from './plan';
import { defaultBookSpec, defaultSection, serializeSpec, validateBookSpec, type BookSpec, type MazeSectionSpec } from './spec';

/*
 * Book presets (T19): ready-made starting books the builder opens from a link,
 * /book-builder?preset=<id>, such as the holiday printable pages' "Build a Christmas word
 * search book for KDP". A small typed registry: only these ids are accepted (anything else
 * in the URL is ignored), and each is an ordinary BookSpec, so the visitor edits it like any
 * book. Each preset lays out with no blocking issues (presets.test.ts).
 */

export const BOOK_PRESET_IDS = ['christmas', 'thanksgiving', 'valentines', 'st-patricks', 'easter', 'sudoku', 'large-print-word-search', 'kids-mazes', 'kids-sudoku'] as const;
export type BookPresetId = (typeof BOOK_PRESET_IDS)[number];

export interface BookPreset {
  id: BookPresetId;
  /** How the builder names it: "the Christmas word search book". */
  name: string;
  spec: BookSpec;
}

const wordSearchBook = (title: string, subtitle: string, seed: number, count: number, themes: string[]): BookSpec => ({
  ...defaultBookSpec(),
  seed,
  title,
  subtitle,
  sections: [{ ...defaultSection('wordsearch', 's1'), count, gridSize: 15, wordsPerPuzzle: 15, difficulty: 'medium', words: { source: 'themes', themes } }],
});

/** The printable sudoku hub's "Make a sudoku book for KDP" (T20): 8.5 × 11, easy to hard, two a page, solutions at the back. */
const sudokuBook = (): BookSpec => ({
  ...defaultBookSpec(),
  seed: 2120,
  title: 'Sudoku Puzzle Book',
  subtitle: '120 Puzzles from Easy to Hard, with Solutions',
  trim: '8.5x11',
  sections: [{ ...defaultSection('sudoku', 's1'), count: 120, perPage: 2, difficulty: { easy: 34, medium: 33, hard: 33 }, order: 'easiest-first' }],
});

/**
 * The large print word search page's "Make a large print word search book for KDP" (T21):
 * 8.5 × 11, large print, 100 easy 13 × 13 puzzles over the seniors-friendly themes, compact
 * answers at the back, blank pages left blank (no notes pages).
 */
const largePrintWordSearchBook = (): BookSpec => ({
  ...defaultBookSpec(),
  seed: 2121,
  title: 'Large Print Word Search',
  subtitle: '100 Easy-to-Read Puzzles with Solutions',
  trim: '8.5x11',
  largePrint: true,
  largePrintAnswers: 'compact',
  blankPageStyle: 'blank',
  sections: [
    {
      ...defaultSection('wordsearch', 's1'),
      count: 100,
      gridSize: 13,
      wordsPerPuzzle: 12,
      difficulty: 'easy',
      words: { source: 'themes', themes: ['nostalgia', 'birds', 'garden', 'travel', 'music'] },
    },
  ],
});

const middle = ({ min, max }: { min: number; max: number }) => Math.round((min + max) / 2);

/** A kids' maze section at a level: the level's paths and Finish, the middle of the kids' size range. */
function kidsMazeSection(id: string, difficulty: MazeDifficulty, count: number, perPage: PuzzlesPerPage, title: string): MazeSectionSpec {
  const preset = mazePresetFor('kids', difficulty);
  return {
    ...defaultSection('maze', id),
    title,
    count,
    perPage,
    audience: 'kids',
    difficulty,
    size: { cols: middle(preset.cols), rows: middle(preset.rows) },
    algorithm: preset.algorithm,
    endpoints: preset.endpoints,
  };
}

/**
 * The printable mazes hub's "Make a kids' maze book for KDP" (T22): 8.5 × 11, kids' squares,
 * three sections from easy to hard, solutions at the back. Easy mazes go two to a page; the
 * medium and hard ones are too wide for two kids' mazes side by side, so they take a page each.
 */
const kidsMazeBook = (): BookSpec => ({
  ...defaultBookSpec(),
  seed: 2122,
  title: 'Mazes for Kids',
  subtitle: '90 Mazes from Easy to Hard, with Solutions',
  trim: '8.5x11',
  sections: [
    kidsMazeSection('easy', 'easy', 40, 2, 'Easy Mazes'),
    kidsMazeSection('medium', 'medium', 30, 1, 'Medium Mazes'),
    kidsMazeSection('hard', 'hard', 20, 1, 'Hard Mazes'),
  ],
});

/**
 * The kids' sudoku page's "Make a kids' sudoku book for KDP" (T20b): 8.5 × 11, 60 4 × 4
 * puzzles four to a page, then 60 6 × 6 puzzles two to a page, each section easy to medium
 * (half each, easiest first), solutions at the back.
 */
const kidsSudokuBook = (): BookSpec => ({
  ...defaultBookSpec(),
  seed: 2123,
  title: 'Sudoku for Kids',
  subtitle: '120 Easy to Medium Puzzles in 4 × 4 and 6 × 6 Grids, with Solutions',
  trim: '8.5x11',
  sections: [
    { ...defaultSection('sudoku', 'four'), title: '4 × 4 Sudoku', size: 4, count: 60, perPage: 4, difficulty: { easy: 50, medium: 50 }, order: 'easiest-first' },
    { ...defaultSection('sudoku', 'six'), title: '6 × 6 Sudoku', size: 6, count: 60, perPage: 2, difficulty: { easy: 50, medium: 50 }, order: 'easiest-first' },
  ],
});

const PRESETS: Record<BookPresetId, Omit<BookPreset, 'id'>> = {
  christmas: {
    name: 'the Christmas word search book',
    spec: wordSearchBook('Christmas Word Search', '60 Festive Puzzles with Solutions', 1225, 60, ['christmas', 'winter-holidays']),
  },
  thanksgiving: {
    name: 'the Thanksgiving word search book',
    spec: wordSearchBook('Thanksgiving Word Search', '40 Puzzles for the Holiday, with Solutions', 1126, 40, ['thanksgiving']),
  },
  valentines: {
    name: 'the Valentine’s word search book',
    spec: wordSearchBook('Valentine’s Day Word Search', '40 Puzzles Full of Hearts, with Solutions', 214, 40, ['valentines']),
  },
  'st-patricks': {
    name: 'the St. Patrick’s Day word search book',
    spec: wordSearchBook('St. Patrick’s Day Word Search', '40 Puzzles for March 17, with Solutions', 317, 40, ['st-patricks']),
  },
  easter: {
    name: 'the Easter word search book',
    spec: wordSearchBook('Easter Word Search', '40 Spring and Easter Puzzles, with Solutions', 328, 40, ['easter']),
  },
  sudoku: { name: 'the sudoku book', spec: sudokuBook() },
  'large-print-word-search': { name: 'the large print word search book', spec: largePrintWordSearchBook() },
  'kids-mazes': { name: 'the kids’ maze book', spec: kidsMazeBook() },
  'kids-sudoku': { name: 'the kids’ sudoku book', spec: kidsSudokuBook() },
};

export const isBookPresetId = (id: string | null): id is BookPresetId => (BOOK_PRESET_IDS as readonly (string | null)[]).includes(id);

/** The preset, validated (a copy each call, so editing it never changes the registry); null for an unknown id. */
export function bookPreset(id: string | null): BookPreset | null {
  if (!isBookPresetId(id)) return null;
  const { spec, issues } = validateBookSpec(JSON.parse(serializeSpec(PRESETS[id].spec)));
  if (issues.length > 0) throw new Error(`Book preset "${id}": ${issues.map((i) => `${i.path}: ${i.message}`).join('; ')}`);
  return { id, name: PRESETS[id].name, spec };
}

/** The preset id in a query string (`?preset=christmas`), or null when there is none or it isn't known. */
export function presetFromSearch(search: string): BookPresetId | null {
  const id = new URLSearchParams(search).get('preset');
  return isBookPresetId(id) ? id : null;
}
