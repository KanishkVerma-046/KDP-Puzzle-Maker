import { MAX_SEED } from '@lib/tools/generator';
import { MAX_GRID_SIZE, MIN_GRID_SIZE } from '@lib/puzzles/wordsearch/limits';
import type { WordSearchDifficulty } from '@lib/puzzles/wordsearch/presets';

/*
 * Printable sets (T19): ready-made puzzles the site offers as instant PDF downloads, one
 * JSON file each in src/content/printables/<id>.json. A set fixes everything that makes
 * its puzzles (type, engine settings, word lists, seed) and its files (page sizes, answer
 * layout, the PDF date), so every build makes byte-identical files. The build makes each
 * set's PDFs, a preview of its first puzzle and a Pinterest pin image (build.ts); pages
 * show them with PrintableCard. Checked with hand-written rules, like the word lists.
 */

export const PRINTABLE_PAGE_SIZES = ['letter', 'a4'] as const;
export type PrintablePageSizeId = (typeof PRINTABLE_PAGE_SIZES)[number];

export const PAGE_SIZE_LABELS: Record<PrintablePageSizeId, string> = { letter: 'Letter', a4: 'A4' };

const DIFFICULTIES: readonly WordSearchDifficulty[] = ['easy', 'medium', 'hard'];

export const PRINTABLE_LIMITS = {
  /** Puzzles in one PDF. */
  maxPuzzles: 50,
  /** Answer key thumbnails per page. */
  maxAnswersPerPage: 9,
  minWords: 5,
  maxWords: 40,
  titleMax: 80,
  descriptionMax: 200,
} as const;

export interface PrintableSet {
  /** The file name without .json; the files are /printables/<id>-letter.pdf and so on. */
  id: string;
  /** The page that offers the set ("/christmas-word-search"). */
  page: string;
  type: 'wordsearch';
  /** The card's heading and the PDF's title ("Christmas word search for kids"). */
  title: string;
  /** The heading printed on a single puzzle's page ("Christmas Word Search"). Packs use each list's title. */
  puzzleTitle: string;
  /** One sentence: the card, the PDF's subject and the pin's description. */
  description: string;
  /** Who it's for, as the card says it ("Kids", "Adults"). */
  audience: string;
  /** The engine preset: directions and filler. */
  difficulty: WordSearchDifficulty;
  /** Square grid, rows = columns. */
  gridSize: number;
  wordsPerPuzzle: number;
  /** Word list ids, used in rotation: puzzle N takes list N mod the count. */
  wordLists: string[];
  puzzles: number;
  /** Puzzles on each page: word searches take a whole page. */
  perPage: 1;
  /** 'pages': a full answer page per puzzle; a number: an answer key with that many to a page. */
  answers: 'pages' | number;
  largePrint: boolean;
  /** The job seed: puzzle N is seeded deriveSeed(seed, 'puzzle-N'), as in the makers. */
  seed: number;
  /** YYYY-MM-DD: the PDFs' creation date, fixed so every build makes the same bytes. */
  date: string;
  pageSizes: PrintablePageSizeId[];
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown, max: number): value is string => typeof value === 'string' && value.trim() !== '' && value.length <= max;
const isWhole = (value: unknown, min: number, max: number): value is number => Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Everything wrong with a parsed set file, in order; empty when it passes. `lists` gives
 * each known word list's word count, so a set can't name a missing list or ask for more
 * words than a list has.
 */
export function printableSetProblems(raw: unknown, fileId: string, lists: ReadonlyMap<string, number>): string[] {
  if (!isRecord(raw)) return ['a printable set must be a JSON object'];
  const problems: string[] = [];
  const { maxPuzzles, maxAnswersPerPage, minWords, maxWords, titleMax, descriptionMax } = PRINTABLE_LIMITS;
  if (raw.id !== fileId) problems.push(`id "${String(raw.id)}" does not match the file name "${fileId}.json"`);
  if (!ID.test(fileId)) problems.push(`the file name "${fileId}" must be lowercase letters, digits and single hyphens`);
  if (typeof raw.page !== 'string' || !/^\/[a-z0-9-]+(?:\/[a-z0-9-]+)*$/.test(raw.page)) problems.push('page must be a site path such as "/christmas-word-search"');
  if (raw.type !== 'wordsearch') problems.push(`type must be "wordsearch", got "${String(raw.type)}"`);
  for (const key of ['title', 'puzzleTitle', 'audience'] as const) {
    if (!isText(raw[key], titleMax)) problems.push(`${key} must be text of 1 to ${titleMax} characters`);
  }
  if (!isText(raw.description, descriptionMax)) problems.push(`description must be text of 1 to ${descriptionMax} characters`);
  if (!DIFFICULTIES.includes(raw.difficulty as WordSearchDifficulty)) problems.push(`difficulty must be easy, medium or hard, got "${String(raw.difficulty)}"`);
  if (!isWhole(raw.gridSize, MIN_GRID_SIZE, MAX_GRID_SIZE)) problems.push(`gridSize must be a whole number from ${MIN_GRID_SIZE} to ${MAX_GRID_SIZE}`);
  if (!isWhole(raw.wordsPerPuzzle, minWords, maxWords)) problems.push(`wordsPerPuzzle must be a whole number from ${minWords} to ${maxWords}`);
  if (!Array.isArray(raw.wordLists) || raw.wordLists.length === 0 || !raw.wordLists.every((id) => typeof id === 'string')) {
    problems.push('wordLists must be a non-empty array of word list ids');
  } else {
    for (const id of raw.wordLists as string[]) {
      const count = lists.get(id);
      if (count === undefined) problems.push(`word list "${id}" doesn't exist (data/wordlists/${id}.json)`);
      else if (isWhole(raw.wordsPerPuzzle, minWords, maxWords) && count < raw.wordsPerPuzzle) {
        problems.push(`word list "${id}" has ${count} words, fewer than wordsPerPuzzle (${raw.wordsPerPuzzle})`);
      }
    }
  }
  if (!isWhole(raw.puzzles, 1, maxPuzzles)) problems.push(`puzzles must be a whole number from 1 to ${maxPuzzles}`);
  if (raw.perPage !== 1) problems.push('perPage must be 1: a word search takes a whole page');
  if (raw.answers !== 'pages' && !isWhole(raw.answers, 1, maxAnswersPerPage)) {
    problems.push(`answers must be "pages" or answers per page, 1 to ${maxAnswersPerPage}`);
  }
  if (typeof raw.largePrint !== 'boolean') problems.push('largePrint must be true or false');
  if (!isWhole(raw.seed, 0, MAX_SEED)) problems.push(`seed must be a whole number from 0 to ${MAX_SEED}`);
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

/** The set, typed, or one error naming the file and listing every problem. */
export function validatePrintableSet(raw: unknown, fileId: string, lists: ReadonlyMap<string, number>): PrintableSet {
  const problems = printableSetProblems(raw, fileId, lists);
  if (problems.length > 0) throw new Error(`src/content/printables/${fileId}.json:\n${problems.map((p) => `- ${p}`).join('\n')}`);
  return raw as unknown as PrintableSet;
}

/** Where the build serves a set's files. */
export const printablePdfPath = (set: Pick<PrintableSet, 'id'>, size: PrintablePageSizeId): string => `/printables/${set.id}-${size}.pdf`;
export const printablePreviewPath = (set: Pick<PrintableSet, 'id'>): string => `/printables/${set.id}.svg`;
export const printablePinPath = (set: Pick<PrintableSet, 'id'>): string => `/printables/${set.id}-pin.png`;

/** The PDF's creation date (midnight UTC on the set's day). */
export const printableDate = (set: Pick<PrintableSet, 'date'>): Date => new Date(`${set.date}T00:00:00Z`);

const DIFFICULTY_LABELS: Record<WordSearchDifficulty, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
export const difficultyLabel = (set: Pick<PrintableSet, 'difficulty'>): string => DIFFICULTY_LABELS[set.difficulty];

/** The job label of puzzle `index` (0-based), as the makers use: its seed is deriveSeed(seed, label). */
export const printablePuzzleLabel = (index: number): string => `puzzle-${index + 1}`;
