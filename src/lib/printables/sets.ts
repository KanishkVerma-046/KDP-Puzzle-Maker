import { BLANK_SUDOKU_SHEET_COUNTS, PRINTABLE_SHEET_COUNTS, SHEET_COUNTS, type PrintableSheetCount, type SheetCount } from '@lib/pdf/fit';
import type { MazeAlgorithm, MazeAudience, MazeDifficulty, MazeEndpoints, SudokuDifficulty, SudokuGridSize } from '@lib/puzzles';
import { MAX_MAZE_SIZE, MAZE_ALGORITHMS, MAZE_ENDPOINTS } from '@lib/puzzles/maze/limits';
import { MAZE_MIN_CELL_IN } from '@lib/puzzles/maze/presets';
import { DIFFICULTIES as SUDOKU_DIFFICULTIES, SUDOKU_GRID_SIZES, sudokuDifficultiesFor } from '@lib/puzzles/sudoku/bands';
import { ENGINE_MIN_GRID_SIZE, MAX_GRID_SIZE, MIN_GRID_SIZE } from '@lib/puzzles/wordsearch/limits';
import type { WordSearchDifficulty } from '@lib/puzzles/wordsearch/presets';
import { MAX_SEED } from '@lib/tools/generator';

/*
 * Printable sets (T19, T20): ready-made puzzles the site offers as instant PDF downloads, one
 * JSON file each in src/content/printables/<id>.json. A set fixes everything that makes
 * its puzzles (type, engine settings, word lists, seed) and its files (page sizes, answer
 * layout, the PDF date), so every build makes byte-identical files. The build makes each
 * set's PDFs, a preview of its first page and a Pinterest pin image (build.ts); pages
 * show them with PrintableCard. Checked with hand-written rules, like the word lists.
 *
 * Four types: word search (one puzzle a page), sudoku (sheets of 1, 2, 3, 4 or 6, answer
 * sheets mirroring them at the back), blank sudoku grids (1, 2, 4 or 6 empty grids a
 * page, no answers) and mazes (T22: sheets of 1, 2, 4 or 6, answer sheets at the back).
 */

export const PRINTABLE_PAGE_SIZES = ['letter', 'a4'] as const;
export type PrintablePageSizeId = (typeof PRINTABLE_PAGE_SIZES)[number];

export const PAGE_SIZE_LABELS: Record<PrintablePageSizeId, string> = { letter: 'Letter', a4: 'A4' };

export const PRINTABLE_TYPES = ['wordsearch', 'sudoku', 'sudoku-blank', 'maze'] as const;
export type PrintableType = (typeof PRINTABLE_TYPES)[number];

const WORD_SEARCH_DIFFICULTIES: readonly WordSearchDifficulty[] = ['easy', 'medium', 'hard'];

export const PRINTABLE_LIMITS = {
  /** Puzzles (or blank grids) in one PDF. */
  maxPuzzles: 50,
  /** Answer key thumbnails per page. */
  maxAnswersPerPage: 9,
  minWords: 5,
  maxWords: 40,
  titleMax: 80,
  descriptionMax: 200,
  /** Card positions on one page. */
  maxOrder: 99,
  /** A maze run's own level word ("Quick"). */
  labelMax: 20,
} as const;

interface SetCommon {
  /** The file name without .json; the files are /printables/<id>-letter.pdf and so on. */
  id: string;
  /** The page that offers the set ("/christmas-word-search"). */
  page: string;
  /**
   * Where the set's card sits on its page, from 1; unique per page. Every list of a page's
   * sets (its cards, a hub's list of its subpages' sets) follows it (setsForPage).
   */
  order: number;
  /** The card's heading and the PDF's title ("Christmas word search for kids"). */
  title: string;
  /**
   * The heading printed on the pages: a single word search's title ("Christmas Word Search"),
   * a sudoku sheet's heading before its level ("Sudoku"), the blank grids' title line.
   */
  puzzleTitle: string;
  /** One sentence: the card, the PDF's subject and the pin's description. */
  description: string;
  /** Who it's for, as the card says it ("Kids", "Adults"). */
  audience: string;
  /** Puzzles in the PDF (blank sets: grids). */
  puzzles: number;
  largePrint: boolean;
  /** YYYY-MM-DD: the PDFs' creation date, fixed so every build makes the same bytes. */
  date: string;
  pageSizes: PrintablePageSizeId[];
}

export interface WordSearchSet extends SetCommon {
  type: 'wordsearch';
  /** The engine preset: directions and filler. */
  difficulty: WordSearchDifficulty;
  /** Square grid, rows = columns: 10–25, or from 8 for jumbo sets. */
  gridSize: number;
  wordsPerPuzzle: number;
  /** Word list ids, used in rotation: puzzle N takes list N mod the count. */
  wordLists: string[];
  /** Puzzles on each page: word searches take a whole page. */
  perPage: 1;
  /** 'pages': a full answer page per puzzle; a number: an answer key with that many to a page. */
  answers: 'pages' | number;
  /** The job seed: puzzle N is seeded deriveSeed(seed, 'puzzle-N'), as in the makers. */
  seed: number;
  /**
   * Jumbo print (T21): large print with grid letters at 24 pt or more and the word bank at
   * 18 pt or more (`JUMBO_PRINT`). Needs `largePrint` and full answer pages.
   */
  jumbo?: boolean;
  /**
   * Use only the lists' words of at most this many letters (jumbo sets' short words). The
   * grid must hold the longest word that remains, and enough must remain for wordsPerPuzzle.
   */
  maxLetters?: number;
}

export interface SudokuSet extends SetCommon {
  type: 'sudoku';
  /**
   * Grid side (T20b), default 9; or several in runs, the puzzles split evenly between them
   * (a kids' pack: [4, 6], twelve 4 × 4 then twelve 6 × 6). Sheets never mix sizes. 6 and 4
   * take easy and medium only.
   */
  size?: SudokuGridSize | SudokuGridSize[];
  /**
   * One level, or several in runs: the puzzles split evenly between them in this order
   * (["easy", "medium", "hard"] over 24 puzzles: 8 of each). With several sizes the levels
   * run inside each size's block (sizes [4, 6], levels [easy, medium] over 24: 6 easy 4 × 4,
   * 6 medium 4 × 4, 6 easy 6 × 6, 6 medium 6 × 6).
   */
  difficulty: SudokuDifficulty | SudokuDifficulty[];
  /** Puzzles on each sheet; `puzzles` fills whole sheets. */
  perPage: PrintableSheetCount;
  seed: number;
}

export interface BlankSudokuSet extends SetCommon {
  type: 'sudoku-blank';
  /** Grids on each page; `puzzles` fills whole pages. */
  perPage: SheetCount;
}

/**
 * One kind of maze in a maze set (T22): the squares' audience, the level its heading names,
 * its size and how it is carved, as the maze maker sets them.
 */
export interface MazeRun {
  /** Whose squares: 'kids' at 0.4 in or more, 'adults' at 0.15 in (MAZE_MIN_CELL_IN). */
  squares: MazeAudience;
  /** The level on the page heading ("Maze · Easy") and the card. */
  difficulty: MazeDifficulty;
  /**
   * A word the heading, card and pin show in place of the level, for a run that sits outside
   * its level's preset ("Quick": the adults' six-maze sheet is smaller than medium).
   */
  label?: string;
  cols: number;
  rows: number;
  algorithm: MazeAlgorithm;
  endpoints: MazeEndpoints;
}

export interface MazeSet extends SetCommon {
  type: 'maze';
  /**
   * One kind of maze, or several in runs: the puzzles split evenly between them in this
   * order (two runs over 10 mazes: 5 of each). The mazes on one sheet must share their
   * squares, level, size and endpoints; their algorithms may differ.
   */
  mazes: MazeRun[];
  /** Mazes on each sheet; `puzzles` fills whole sheets. */
  perPage: SheetCount;
  /** Maze N is seeded deriveSeed(seed, 'puzzle-N'), as in the maze maker. */
  seed: number;
}

export type PrintableSet = WordSearchSet | SudokuSet | BlankSudokuSet | MazeSet;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown, max: number): value is string => typeof value === 'string' && value.trim() !== '' && value.length <= max;
const isWhole = (value: unknown, min: number, max: number): value is number => Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Fields every type has. */
function commonProblems(raw: Record<string, unknown>, fileId: string): string[] {
  const problems: string[] = [];
  const { maxPuzzles, titleMax, descriptionMax } = PRINTABLE_LIMITS;
  if (raw.id !== fileId) problems.push(`id "${String(raw.id)}" does not match the file name "${fileId}.json"`);
  if (!ID.test(fileId)) problems.push(`the file name "${fileId}" must be lowercase letters, digits and single hyphens`);
  if (typeof raw.page !== 'string' || !/^\/[a-z0-9-]+(?:\/[a-z0-9-]+)*$/.test(raw.page)) problems.push('page must be a site path such as "/christmas-word-search"');
  if (!(PRINTABLE_TYPES as readonly unknown[]).includes(raw.type)) problems.push(`type must be ${PRINTABLE_TYPES.map((t) => `"${t}"`).join(', ')}, got "${String(raw.type)}"`);
  for (const key of ['title', 'puzzleTitle', 'audience'] as const) {
    if (!isText(raw[key], titleMax)) problems.push(`${key} must be text of 1 to ${titleMax} characters`);
  }
  if (!isWhole(raw.order, 1, PRINTABLE_LIMITS.maxOrder)) problems.push(`order must be a whole number from 1 to ${PRINTABLE_LIMITS.maxOrder}`);
  if (!isText(raw.description, descriptionMax)) problems.push(`description must be text of 1 to ${descriptionMax} characters`);
  if (!isWhole(raw.puzzles, 1, maxPuzzles)) problems.push(`puzzles must be a whole number from 1 to ${maxPuzzles}`);
  if (typeof raw.largePrint !== 'boolean') problems.push('largePrint must be true or false');
  if (typeof raw.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.date) || Number.isNaN(Date.parse(`${raw.date}T00:00:00Z`))) {
    problems.push('date must be a day as YYYY-MM-DD');
  }
  const sizes = raw.pageSizes;
  if (
    !Array.isArray(sizes) ||
    sizes.length === 0 ||
    new Set(sizes).size !== sizes.length ||
    !sizes.every((s) => (PRINTABLE_PAGE_SIZES as readonly unknown[]).includes(s))
  ) {
    problems.push(`pageSizes must list ${PRINTABLE_PAGE_SIZES.join(' and/or ')}, each once`);
  }
  return problems;
}

const seedProblem = (raw: Record<string, unknown>): string[] => (isWhole(raw.seed, 0, MAX_SEED) ? [] : [`seed must be a whole number from 0 to ${MAX_SEED}`]);

function wordSearchProblems(raw: Record<string, unknown>, lists: ReadonlyMap<string, number>, letters?: ReadonlyMap<string, readonly number[]>): string[] {
  const problems: string[] = [];
  const { maxAnswersPerPage, minWords, maxWords } = PRINTABLE_LIMITS;
  if (!WORD_SEARCH_DIFFICULTIES.includes(raw.difficulty as WordSearchDifficulty)) problems.push(`difficulty must be easy, medium or hard, got "${String(raw.difficulty)}"`);
  // Grids under the makers' 10 are for jumbo print only, where the letters need them.
  const smallest = raw.jumbo === true ? ENGINE_MIN_GRID_SIZE : MIN_GRID_SIZE;
  const gridOk = isWhole(raw.gridSize, smallest, MAX_GRID_SIZE);
  if (!gridOk) problems.push(`gridSize must be a whole number from ${smallest} to ${MAX_GRID_SIZE}${raw.jumbo === true ? '' : ` (from ${ENGINE_MIN_GRID_SIZE} for jumbo sets)`}`);
  if (!isWhole(raw.wordsPerPuzzle, minWords, maxWords)) problems.push(`wordsPerPuzzle must be a whole number from ${minWords} to ${maxWords}`);
  const maxOk = raw.maxLetters === undefined || isWhole(raw.maxLetters, 2, MAX_GRID_SIZE);
  if (!maxOk) problems.push(`maxLetters must be a whole number from 2 to ${MAX_GRID_SIZE}`);
  const cap = maxOk && typeof raw.maxLetters === 'number' ? raw.maxLetters : Infinity;
  if (!Array.isArray(raw.wordLists) || raw.wordLists.length === 0 || !raw.wordLists.every((id) => typeof id === 'string')) {
    problems.push('wordLists must be a non-empty array of word list ids');
  } else {
    for (const id of raw.wordLists as string[]) {
      const total = lists.get(id);
      const used = letters?.get(id)?.filter((n) => n <= cap);
      const count = used?.length ?? total;
      const shortOnly = cap === Infinity ? '' : ` of at most ${cap} letters`;
      if (total === undefined) problems.push(`word list "${id}" doesn't exist (data/wordlists/${id}.json)`);
      else if (isWhole(raw.wordsPerPuzzle, minWords, maxWords) && count! < raw.wordsPerPuzzle) {
        problems.push(`word list "${id}" has ${count} words${shortOnly}, fewer than wordsPerPuzzle (${raw.wordsPerPuzzle})`);
      }
      // The engine refuses a word longer than the grid, so every word the set uses must fit it.
      const longest = used && used.length > 0 ? Math.max(...used) : undefined;
      if (longest !== undefined && gridOk && longest > (raw.gridSize as number)) {
        problems.push(`word list "${id}" has words of ${longest} letters, too long for ${/^(8|11|18)$/.test(String(raw.gridSize)) ? 'an' : 'a'} ${raw.gridSize} × ${raw.gridSize} grid`);
      }
    }
  }
  if (raw.perPage !== 1) problems.push('perPage must be 1: a word search takes a whole page');
  if (raw.answers !== 'pages' && !isWhole(raw.answers, 1, maxAnswersPerPage)) {
    problems.push(`answers must be "pages" or answers per page, 1 to ${maxAnswersPerPage}`);
  }
  if (raw.jumbo !== undefined) {
    if (typeof raw.jumbo !== 'boolean') problems.push('jumbo must be true or false');
    else if (raw.jumbo) {
      if (raw.largePrint !== true) problems.push('jumbo needs largePrint: true');
      if (raw.answers !== 'pages') problems.push('jumbo needs answers: "pages" (an answer key’s thumbnails are smaller)');
    }
  }
  return [...problems, ...seedProblem(raw)];
}

/** Puzzles that fill whole sheets of `perPage`. */
function sheetProblems(raw: Record<string, unknown>, counts: readonly number[], what: string): string[] {
  if (!counts.includes(raw.perPage as number)) return [`perPage must be ${counts.join(', ')}, got "${String(raw.perPage)}"`];
  if (isWhole(raw.puzzles, 1, PRINTABLE_LIMITS.maxPuzzles) && raw.puzzles % (raw.perPage as number) !== 0) {
    return [`puzzles (${raw.puzzles}) must fill whole ${what} of ${String(raw.perPage)}`];
  }
  return [];
}

function sudokuProblems(raw: Record<string, unknown>): string[] {
  const problems = sheetProblems(raw, PRINTABLE_SHEET_COUNTS, 'sheets');
  const levels = Array.isArray(raw.difficulty) ? raw.difficulty : [raw.difficulty];
  const sizes = raw.size === undefined ? [9] : Array.isArray(raw.size) ? raw.size : [raw.size];
  const sizesOk = sizes.length > 0 && sizes.every((n) => SUDOKU_GRID_SIZES.includes(n as SudokuGridSize)) && new Set(sizes).size === sizes.length;
  if (!sizesOk) problems.push('size must be 9, 6 or 4, or a list of different ones');
  const runs = sizes.length * levels.length;
  if (levels.length === 0 || !levels.every((l) => SUDOKU_DIFFICULTIES.includes(l as SudokuDifficulty)) || new Set(levels).size !== levels.length) {
    problems.push('difficulty must be easy, medium, hard or expert, or a list of different ones');
  } else if (isWhole(raw.puzzles, 1, PRINTABLE_LIMITS.maxPuzzles) && raw.puzzles % runs !== 0) {
    problems.push(
      sizes.length > 1
        ? `puzzles (${raw.puzzles}) must split evenly between the ${sizes.length} sizes and ${levels.length} levels`
        : `puzzles (${raw.puzzles}) must split evenly between the ${levels.length} levels`,
    );
  } else if (sizesOk) {
    const small = (sizes as SudokuGridSize[]).filter((n) => n !== 9);
    if (small.length > 0 && !levels.every((l) => sudokuDifficultiesFor(small[0]!).includes(l as SudokuDifficulty))) {
      problems.push('6 × 6 and 4 × 4 sudoku come in easy and medium only');
    }
    const block = isWhole(raw.puzzles, 1, PRINTABLE_LIMITS.maxPuzzles) ? raw.puzzles / sizes.length : 0;
    if (sizes.length > 1 && typeof raw.perPage === 'number' && block % raw.perPage !== 0) {
      problems.push(`each size’s ${block} puzzles must fill whole sheets of ${raw.perPage}: a sheet holds one grid size`);
    }
  }
  return [...problems, ...seedProblem(raw)];
}

const MAZE_LEVELS: readonly MazeDifficulty[] = ['easy', 'medium', 'hard'];
const MAZE_SQUARES = Object.keys(MAZE_MIN_CELL_IN) as MazeAudience[];
/** The smallest maze side a set may ask for (the maze maker's smallest). */
const MIN_MAZE_SIDE = 5;

/** The run of maze `index` (0-based): the puzzles run through the kinds in even blocks. */
export function mazeRunOf(set: Pick<MazeSet, 'mazes' | 'puzzles'>, index: number): MazeRun {
  return set.mazes[Math.floor(index / (set.puzzles / set.mazes.length))]!;
}

const sameSheet = (a: MazeRun, b: MazeRun) =>
  a.squares === b.squares && a.difficulty === b.difficulty && a.label === b.label && a.cols === b.cols && a.rows === b.rows && a.endpoints === b.endpoints;

function mazeRunProblems(run: unknown, at: string): string[] {
  if (!isRecord(run)) return [`${at} must be an object`];
  const problems: string[] = [];
  if (!MAZE_SQUARES.includes(run.squares as MazeAudience)) problems.push(`${at}.squares must be ${MAZE_SQUARES.map((s) => `"${s}"`).join(' or ')}`);
  if (!MAZE_LEVELS.includes(run.difficulty as MazeDifficulty)) problems.push(`${at}.difficulty must be easy, medium or hard`);
  if (run.label !== undefined && !isText(run.label, PRINTABLE_LIMITS.labelMax)) problems.push(`${at}.label must be text of 1 to ${PRINTABLE_LIMITS.labelMax} characters`);
  for (const key of ['cols', 'rows'] as const) {
    if (!isWhole(run[key], MIN_MAZE_SIDE, MAX_MAZE_SIZE)) problems.push(`${at}.${key} must be a whole number from ${MIN_MAZE_SIDE} to ${MAX_MAZE_SIZE}`);
  }
  if (!(MAZE_ALGORITHMS as readonly unknown[]).includes(run.algorithm)) problems.push(`${at}.algorithm must be ${MAZE_ALGORITHMS.join(', ')}`);
  if (!(MAZE_ENDPOINTS as readonly unknown[]).includes(run.endpoints)) problems.push(`${at}.endpoints must be ${MAZE_ENDPOINTS.join(' or ')}`);
  return problems;
}

function mazeProblems(raw: Record<string, unknown>): string[] {
  const problems = sheetProblems(raw, SHEET_COUNTS, 'sheets');
  if (raw.largePrint !== false) problems.push('largePrint must be false: maze printables use the standard labels');
  if (!Array.isArray(raw.mazes) || raw.mazes.length === 0) return [...problems, 'mazes must list one or more kinds of maze', ...seedProblem(raw)];
  const runProblems = raw.mazes.flatMap((run, i) => mazeRunProblems(run, `mazes[${i}]`));
  problems.push(...runProblems);
  const puzzles = raw.puzzles;
  if (isWhole(puzzles, 1, PRINTABLE_LIMITS.maxPuzzles) && puzzles % raw.mazes.length !== 0) {
    problems.push(`puzzles (${puzzles}) must split evenly between the ${raw.mazes.length} kinds of maze`);
  } else if (runProblems.length === 0 && problems.length === 0 && isWhole(puzzles, 1, PRINTABLE_LIMITS.maxPuzzles)) {
    const set = raw as unknown as MazeSet;
    for (let sheet = 0; sheet < puzzles / set.perPage; sheet++) {
      const first = mazeRunOf(set, sheet * set.perPage);
      for (let i = 1; i < set.perPage; i++) {
        if (!sameSheet(first, mazeRunOf(set, sheet * set.perPage + i))) {
          problems.push(`sheet ${sheet + 1} mixes mazes of different squares, levels, sizes or endpoints`);
          break;
        }
      }
    }
  }
  return [...problems, ...seedProblem(raw)];
}

/**
 * Everything wrong with a parsed set file, in order; empty when it passes. `lists` gives
 * each known word list's word count, so a set can't name a missing list or ask for more
 * words than a list has; `letters` (optional) the letters in each of a list's words, so every
 * word a word search set uses fits its grid (and `maxLetters` leaves enough of them). Whether the pages fit (large print on a 6-up sheet) is the
 * renderer's to say: a set that doesn't fit fails the build with its message.
 */
export function printableSetProblems(raw: unknown, fileId: string, lists: ReadonlyMap<string, number>, letters?: ReadonlyMap<string, readonly number[]>): string[] {
  if (!isRecord(raw)) return ['a printable set must be a JSON object'];
  const problems = commonProblems(raw, fileId);
  if (raw.type === 'wordsearch') problems.push(...wordSearchProblems(raw, lists, letters));
  else if (raw.type === 'sudoku') problems.push(...sudokuProblems(raw));
  else if (raw.type === 'sudoku-blank') problems.push(...sheetProblems(raw, BLANK_SUDOKU_SHEET_COUNTS, 'pages'));
  else if (raw.type === 'maze') problems.push(...mazeProblems(raw));
  return problems;
}

/** The set, typed, or one error naming the file and listing every problem. */
export function validatePrintableSet(raw: unknown, fileId: string, lists: ReadonlyMap<string, number>, letters?: ReadonlyMap<string, readonly number[]>): PrintableSet {
  const problems = printableSetProblems(raw, fileId, lists, letters);
  if (problems.length > 0) throw new Error(`src/content/printables/${fileId}.json:\n${problems.map((p) => `- ${p}`).join('\n')}`);
  return raw as unknown as PrintableSet;
}

/** Sets by page, then by their card `order` on it. */
export const bySetOrder = (a: Pick<PrintableSet, 'page' | 'order'>, b: Pick<PrintableSet, 'page' | 'order'>): number =>
  a.page.localeCompare(b.page, 'en') || a.order - b.order;

/** Two sets on one page at the same position: "/printable-mazes/adults: order 2 is used by a and b". */
export function orderClashes(sets: readonly Pick<PrintableSet, 'id' | 'page' | 'order'>[]): string[] {
  const seen = new Map<string, string>();
  const clashes: string[] = [];
  for (const set of sets) {
    const key = `${set.page}: order ${set.order}`;
    const other = seen.get(key);
    if (other) clashes.push(`${key} is used by ${other} and ${set.id}`);
    else seen.set(key, set.id);
  }
  return clashes;
}

/** Letters in a word as the grid spells it ("Ice Cream": 8). */
export const wordLetters = (word: string): number => word.replace(/\P{L}/gu, '').length;

/** The words of a list a word search set uses: all of them, or those within its `maxLetters`. */
export const setWords = (set: Pick<WordSearchSet, 'maxLetters'>, words: readonly string[]): readonly string[] =>
  set.maxLetters === undefined ? words : words.filter((w) => wordLetters(w) <= set.maxLetters!);

/** Where the build serves a set's files. */
export const printablePdfPath = (set: Pick<PrintableSet, 'id'>, size: PrintablePageSizeId): string => `/printables/${set.id}-${size}.pdf`;
export const printablePreviewPath = (set: Pick<PrintableSet, 'id'>): string => `/printables/${set.id}.svg`;
export const printablePinPath = (set: Pick<PrintableSet, 'id'>): string => `/printables/${set.id}-pin.png`;

/** The PDF's creation date (midnight UTC on the set's day). */
export const printableDate = (set: Pick<PrintableSet, 'date'>): Date => new Date(`${set.date}T00:00:00Z`);

const capitalise = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** A sudoku set's levels in order (one or several). */
export const sudokuLevels = (set: Pick<SudokuSet, 'difficulty'>): SudokuDifficulty[] => (Array.isArray(set.difficulty) ? [...set.difficulty] : [set.difficulty]);

/** A sudoku set's grid sizes in order (9 when it names none). */
export const sudokuSizes = (set: Pick<SudokuSet, 'size'>): SudokuGridSize[] => (set.size === undefined ? [9] : Array.isArray(set.size) ? [...set.size] : [set.size]);

/** The grid size of a sudoku set's puzzle `index` (0-based): the puzzles run through the sizes in even blocks. */
export function sudokuSizeOf(set: Pick<SudokuSet, 'size' | 'puzzles'>, index: number): SudokuGridSize {
  const sizes = sudokuSizes(set);
  return sizes[Math.floor(index / (set.puzzles / sizes.length))]!;
}

/**
 * The level of a sudoku set's puzzle `index` (0-based): the puzzles run through the levels
 * in even runs, inside each size's block when the set has several sizes.
 */
export function sudokuLevelOf(set: Pick<SudokuSet, 'difficulty' | 'puzzles'> & Partial<Pick<SudokuSet, 'size'>>, index: number): SudokuDifficulty {
  const levels = sudokuLevels(set);
  const block = set.puzzles / sudokuSizes(set).length;
  return levels[Math.floor((index % block) / (block / levels.length))]!;
}

/** The index of puzzle `index` among the set's puzzles of its size: a 4 × 4 puzzle's place in its deck. */
export const sudokuIndexInSize = (set: Pick<SudokuSet, 'size' | 'puzzles'>, index: number): number => index % (set.puzzles / sudokuSizes(set).length);

/** A maze run's level word: its own `label`, or its level ("Medium"). */
export const mazeRunLabel = (run: Pick<MazeRun, 'difficulty' | 'label'>): string => run.label ?? capitalise(run.difficulty);

/** A maze set's level words in order, each once (labels where a run has one). */
export const mazeLevels = (set: Pick<MazeSet, 'mazes'>): string[] => [...new Set(set.mazes.map((m) => m.label?.toLowerCase() ?? m.difficulty))];

/** "Easy", "Hard and expert", "Easy, medium and hard"; null for blank grids. */
export function difficultyLabel(set: PrintableSet): string | null {
  if (set.type === 'sudoku-blank') return null;
  const levels: string[] = set.type === 'sudoku' ? sudokuLevels(set) : set.type === 'maze' ? mazeLevels(set) : [set.difficulty];
  const words = levels.map((l, i) => (i === 0 ? capitalise(l) : l));
  return words.length < 2 ? words[0]! : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
}

/** The job label of puzzle `index` (0-based), as the makers use: its seed is deriveSeed(seed, label). */
export const printablePuzzleLabel = (index: number): string => `puzzle-${index + 1}`;

/** Pages of puzzles in a set's PDF (sheets for sudoku), before any answers. */
export const printablePuzzlePages = (set: PrintableSet): number => set.puzzles / set.perPage;

/** All pages in a set's PDF: puzzles, then answers (none for blank grids). */
export function printablePageCount(set: PrintableSet): number {
  if (set.type === 'sudoku-blank') return printablePuzzlePages(set);
  if (set.type === 'sudoku' || set.type === 'maze') return 2 * printablePuzzlePages(set);
  return set.puzzles + (set.answers === 'pages' ? set.puzzles : Math.ceil(set.puzzles / set.answers));
}
