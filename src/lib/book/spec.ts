import { getTrim, INK_PAPERS, withArticle, PAPERBACK_TRIMS, type InkPaperId, type MarginProfile } from '@lib/kdp';
import { SELLER_FONT_NAME_MAX } from '@lib/pdf/seller-font';
import { DEFAULT_ANSWER_STYLE, WORD_SEARCH_ANSWER_STYLES, type LargePrintAnswers, type PageNumberPosition, type WordSearchAnswerStyle } from '@lib/pdf/fit';
import type { MazeAlgorithm, MazeAudience, MazeCellStyle, MazeDifficulty, MazeEndpoints, SudokuDifficulty, SudokuGridSize, WordSearchDifficulty } from '@lib/puzzles';
// Leaf modules, not the @lib/puzzles barrel: the engines stay out of page code.
import { CROSSWORD_LIMITS } from '@lib/puzzles/crossword/limits';
import { SAMPLE_ENTRIES } from '@lib/tools/crossword-sample';
import { FILLIN_SIZES, isFillinSize, type FillinSize } from '@lib/puzzles/fillin/limits';
import { MAX_MAZE_SIZE, MAZE_ALGORITHMS, MAZE_ENDPOINTS, MIN_CIRCLE_RINGS } from '@lib/puzzles/maze/limits';
import { mazePresetFor, mazeRings } from '@lib/puzzles/maze/presets';
import { FOUR_BY_FOUR_GRID_COUNT, DIFFICULTIES as SUDOKU_LEVELS, SUDOKU_GRID_SIZES, sudokuDifficultiesFor } from '@lib/puzzles/sudoku/bands';
import { MAX_GRID_SIZE, MIN_GRID_SIZE } from '@lib/puzzles/wordsearch/limits';
import { isShapeId, SHAPE_IDS, type ShapeId } from '@lib/puzzles/wordsearch/shapes';
import { wordSearchPresets } from '@lib/puzzles/wordsearch/presets';
import { MAZE_AUDIENCES, MAZE_LEVELS, MAZE_LIMITS } from '@lib/tools/maze';
import type { PuzzleKind } from '@lib/workers/protocol';
import { BOOK_DEFAULTS } from './defaults';
import type { ScrambleHint } from '@lib/pdf/fit';
import { PAGE_STYLES, type PageStyle } from './page-style';
import { REPLACED_LIMITS } from './replace';
import { BOOK_PLAN_LIMITS, PUZZLES_PER_PAGE, SOLUTIONS_PER_PAGE, type FrontMatter, type PuzzlesPerPage } from './plan';

/*
 * BookSpec: the whole, versioned description of a puzzle book, as plain JSON. The book
 * builder's URL and state (T16) and saved presets (Phase 2, export and import) are this
 * object, so its shape stays stable: change it only with a new specVersion and a
 * migration. `validateBookSpec` reads any JSON value: unknown fields are ignored, missing
 * ones get defaults, and each bad value is an issue naming its field (the default stands
 * in). Documented in docs/book.md.
 */

export const BOOK_SPEC_VERSION = 1;

/** The copyright page's default text: short and neutral. */
export const DEFAULT_COPYRIGHT_TEXT = 'Copyright © {year} {author}. All rights reserved.';
/** The placeholders `copyrightText` may use. */
export const COPYRIGHT_PLACEHOLDERS = ['year', 'title', 'author'] as const;

/** The builder's own limits (not KDP rules; those come from @lib/kdp through the layout). */
export const BOOK_LIMITS = {
  title: 100,
  subtitle: 150,
  author: 100,
  copyrightText: 600,
  sectionTitle: 60,
  /** The line under the name on a section's title page. */
  dividerLine: 150,
  /** Sections and puzzles per section: the page count planner's too (BOOK_PLAN_LIMITS). */
  sections: BOOK_PLAN_LIMITS.sections,
  puzzlesPerSection: BOOK_PLAN_LIMITS.puzzlesPerSection,
  /** Words per word search puzzle. */
  words: { min: 5, max: 40 },
  /** Theme lists in one section (above the number that ship, so all can be ticked), and words in a custom list. */
  themes: 40,
  customWords: 500,
  /** Longest custom entry, in characters as typed ("Ice Cream"). */
  customWordLength: 40,
  /** Longest hidden message, in characters as typed (the maker's limit too). */
  messageLength: 100,
  /** Words per word scramble puzzle. */
  scrambleWords: { min: 3, max: 30 },
  /** Longest clue line read at all (a clue itself may be CLUE_MAX). */
  clueLineLength: 1000,
  /**
   * Puzzles in a 4 × 4 sudoku section (T20b): one for each different 4 × 4 grid, so no two
   * puzzles in a section share a solution.
   */
  fourByFourPuzzles: FOUR_BY_FOUR_GRID_COUNT,
} as const;

/** Percent per level, adding up to 100: { easy: 25, medium: 25, hard: 25, expert: 25 }. */
export type SudokuLevelMix = Partial<Record<SudokuDifficulty, number>>;

/** Theme lists by id, used in rotation (puzzle N takes theme N mod the count), or the seller's own list. */
export type WordSource = { source: 'themes'; themes: string[] } | { source: 'custom'; list: string[] };

interface SectionCommon {
  /**
   * Stable id ("s3"), made when the section is added (`newSectionId`) and kept when sections
   * move. Puzzle seeds come from it (jobs.ts), so moving, adding or removing a section never
   * changes another section's puzzles.
   */
  id: string;
  /** The line under the name on the section's title page; absent when empty. */
  dividerLine?: string;
  /**
   * "New puzzles for this section": 0 at first, one more each time. Above 0 it joins the
   * puzzles' labels ("s2-v1-p17"), so the section gets new seeds and no other section changes.
   */
  variant: number;
  /** Puzzles in the section. */
  count: number;
  perPage: PuzzlesPerPage;
  /** The section's name; per-section numbering labels its puzzles with it ("Sudoku 12"). */
  title: string;
  /** Puzzles replaced one at a time with "New puzzle" (replace.ts). Absent until used. */
  replaced?: ReplacedPuzzle[];
}

export interface ReplacedPuzzle {
  /** Its number in the section, from 1, in generation order (before any easiest-first sort). */
  puzzle: number;
  /** A fingerprint of the puzzle replaced: the entry applies only while the book still makes it. */
  of: string;
  /** The seeds chosen, oldest first: the last applies, "Undo" drops it. */
  takes: number[];
}

export interface WordSearchSectionSpec extends SectionCommon {
  type: 'wordsearch';
  words: WordSource;
  wordsPerPuzzle: number;
  /** Square grid, cells across and down. */
  gridSize: number;
  /** Sets the directions and filler (wordSearchPresets). */
  difficulty: WordSearchDifficulty;
  answerStyle: WordSearchAnswerStyle;
  /**
   * Hidden messages, used in turn (puzzle N takes message N mod the count, so one line gives
   * every puzzle the same one). The unused cells spell it. Absent for none.
   */
  messages?: string[];
  /**
   * Clue mode (the seller's own words only): "word: clue" lines, matched to words by name.
   * The clues print instead of the word list. Present (even empty) means on; absent, off.
   */
  clues?: string[];
  /** Letters only inside this shape; absent, the whole square. */
  shape?: ShapeId;
}

export interface ScrambleSectionSpec extends SectionCommon {
  type: 'scramble';
  words: WordSource;
  wordsPerPuzzle: number;
  /** Under each scramble: nothing, the word's first letter, or the seller's clue. */
  hint: ScrambleHint;
  /** A line to write each word on. */
  answerLines: boolean;
  /** "word: clue" lines for the clue hint (the seller's own words only). */
  clues?: string[];
}

export interface FillinSectionSpec extends SectionCommon {
  type: 'fillin';
  /** Grid side: 9, 11, 13 (the default), 15 or 17. */
  size: FillinSize;
}

export interface CrosswordSectionSpec extends SectionCommon {
  type: 'crossword';
  /** The seller's own "word, clue" lines, as typed. */
  entries: string[];
  /** Words dealt to each puzzle; a shorter list is used whole. */
  wordsPerPuzzle: number;
  /** Words (grid form) the seller agreed to leave out of puzzles they don't cross into. */
  leftOut?: string[];
}

export interface SudokuSectionSpec extends SectionCommon {
  type: 'sudoku';
  /** Grid side (T20b): 9, or 6 and 4 for kids (easy and medium only). Default 9. */
  size: SudokuGridSize;
  difficulty: SudokuDifficulty | SudokuLevelMix;
  /** 'easiest-first' reorders the section by rating after generation (docs/book.md). */
  order: 'as-generated' | 'easiest-first';
}

export interface MazeSectionSpec extends SectionCommon {
  type: 'maze';
  audience: MazeAudience;
  difficulty: MazeDifficulty;
  size: { cols: number; rows: number };
  algorithm: MazeAlgorithm;
  endpoints: MazeEndpoints;
  /** Only the squares inside this shape; absent, the whole rectangle. */
  shape?: ShapeId;
  /** Hexagonal cells or circular rings; absent, squares. */
  cellStyle?: MazeCellStyle;
  /** A circular maze's size; only with 'circle' (`size` then keeps the squares' size). */
  rings?: number;
}

export type SectionSpec = WordSearchSectionSpec | SudokuSectionSpec | MazeSectionSpec | ScrambleSectionSpec | FillinSectionSpec | CrosswordSectionSpec;

export interface BookSpec {
  specVersion: typeof BOOK_SPEC_VERSION;
  /** Every puzzle's seed derives from it and the puzzle's place (docs/book.md). */
  seed: number;
  title: string;
  subtitle: string;
  author: string;
  /** KDP trim id, e.g. '6x9'. */
  trim: string;
  paper: InkPaperId;
  bleed: boolean;
  margins: MarginProfile;
  largePrint: boolean;
  /**
   * Large print only: 'compact' answer thumbnails may set their letters and digits down to
   * 12 pt (our one exception to the 16 pt rule); 'full' keeps them at 16 pt, so fewer fit a page.
   */
  largePrintAnswers: LargePrintAnswers;
  pageNumbers: { show: boolean; position: PageNumberPosition };
  frontMatter: FrontMatter;
  /** 'global': Puzzle 1… across the book; 'per-section': each section from 1, named after it. */
  numbering: 'global' | 'per-section';
  solutions: { include: boolean; perPage: number };
  /** Each puzzle section, and the solutions, start on a right-hand page. */
  startOnRight: boolean;
  /** A title page before each section. Absent when off, so older files and books are unchanged. */
  dividerPages?: boolean;
  /** A border and heading marks on every page (page-style.ts). Absent for none. */
  pageStyle?: PageStyle;
  /**
   * The file name of the seller's own font for titles, headings and front matter (R14).
   * Absent for none. The file itself is never saved: it is chosen again on each visit.
   */
  titleFont?: string;
  /** Copyright, belongs-to and how-to-play pages show their page numbers (the title page never does). */
  frontMatterNumbers: boolean;
  /** "Puzzles created with …" on the copyright page; puzzle pages in a book never carry a credit. */
  copyrightCredit: boolean;
  /**
   * The copyright page's text, with {year}, {title} and {author} filled in; a line break
   * starts a new paragraph. A starting point for sellers, not legal advice (docs/book.md).
   */
  copyrightText: string;
  /** Blank pages stay blank, or become "Notes" pages with writing lines (still blank pages to KDP's rule). */
  blankPageStyle: 'blank' | 'notes';
  sections: SectionSpec[];
}

export interface SpecIssue {
  /** The field, e.g. 'sections[1].count'; '' for the whole spec. */
  path: string;
  message: string;
  /** The value is in the spec as typed: nothing was replaced by a default. */
  kept?: boolean;
}

const SECTION_TITLES: Record<PuzzleKind, string> = { wordsearch: 'Word Search', sudoku: 'Sudoku', maze: 'Maze', scramble: 'Word Scramble', fillin: 'Number Fill-In', crossword: 'Crossword' };
const TYPE_NAMES: Record<PuzzleKind, string> = { wordsearch: 'word search', sudoku: 'sudoku', maze: 'maze', scramble: 'word scramble', fillin: 'number fill-in', crossword: 'crossword' };
const middle = ({ min, max }: { min: number; max: number }) => Math.round((min + max) / 2);

/** A maze section's level settings: the level's paths and Finish, and the middle of the audience's size range. */
function mazeLevel(audience: MazeAudience, difficulty: MazeDifficulty) {
  const preset = mazePresetFor(audience, difficulty);
  return { size: { cols: middle(preset.cols), rows: middle(preset.rows) }, algorithm: preset.algorithm, endpoints: preset.endpoints };
}

/** A section id: up to 12 lowercase letters, digits and hyphens, so it reads well in a URL. */
const SECTION_ID = /^[a-z0-9-]{1,12}$/;

/** An id for a new section: "s" and one more than the highest "sN" in use ("s1" for the first). */
export function newSectionId(sections: readonly Pick<SectionSpec, 'id'>[]): string {
  const used = sections.map((s) => /^s(\d+)$/.exec(s.id)).map((m) => (m ? Number(m[1]) : 0));
  return `s${Math.max(0, ...used) + 1}`;
}

export function defaultSection(type: 'wordsearch', id?: string): WordSearchSectionSpec;
export function defaultSection(type: 'sudoku', id?: string): SudokuSectionSpec;
export function defaultSection(type: 'maze', id?: string): MazeSectionSpec;
export function defaultSection(type: 'scramble', id?: string): ScrambleSectionSpec;
export function defaultSection(type: 'fillin', id?: string): FillinSectionSpec;
export function defaultSection(type: 'crossword', id?: string): CrosswordSectionSpec;
export function defaultSection(type: PuzzleKind, id?: string): SectionSpec;
export function defaultSection(type: PuzzleKind, id = 's1'): SectionSpec {
  const common = { id, variant: 0, count: 50, perPage: BOOK_DEFAULTS.perPage, title: SECTION_TITLES[type] };
  switch (type) {
    case 'wordsearch':
      return {
        type,
        ...common,
        words: { source: 'themes', themes: ['animals'] },
        wordsPerPuzzle: 15,
        gridSize: 15,
        difficulty: 'medium',
        answerStyle: DEFAULT_ANSWER_STYLE,
      };
    case 'sudoku':
      return { type, ...common, size: 9, difficulty: 'medium', order: 'as-generated' };
    case 'maze':
      return { type, ...common, count: 30, audience: 'kids', difficulty: 'easy', ...mazeLevel('kids', 'easy') };
    case 'scramble':
      return { type, ...common, words: { source: 'themes', themes: ['animals'] }, wordsPerPuzzle: 10, hint: 'none', answerLines: true };
    case 'fillin':
      return { type, ...common, size: 13 };
    case 'crossword':
      return { type, ...common, count: 20, entries: SAMPLE_ENTRIES.map(([word, clue]) => `${word}, ${clue}`), wordsPerPuzzle: 10 };
  }
}

export function defaultBookSpec(): BookSpec {
  return {
    specVersion: BOOK_SPEC_VERSION,
    seed: 2026,
    title: 'Puzzle Book',
    subtitle: '',
    author: '',
    trim: BOOK_DEFAULTS.trim,
    paper: BOOK_DEFAULTS.paper,
    bleed: false,
    margins: 'recommended',
    largePrint: false,
    largePrintAnswers: 'compact',
    pageNumbers: { show: true, position: 'outside' },
    frontMatter: { ...BOOK_DEFAULTS.frontMatter },
    numbering: 'global',
    solutions: { include: true, perPage: BOOK_DEFAULTS.solutionsPerPage },
    startOnRight: BOOK_DEFAULTS.startOnRight,
    frontMatterNumbers: false,
    copyrightCredit: false,
    copyrightText: DEFAULT_COPYRIGHT_TEXT,
    blankPageStyle: 'blank',
    sections: [defaultSection('wordsearch')],
  };
}

/**
 * Migrations from each old specVersion to the next: `SPEC_MIGRATIONS[1]` would turn a
 * version 1 object into version 2. Empty while version 1 is the only one.
 */
export const SPEC_MIGRATIONS: Readonly<Record<number, (spec: Record<string, unknown>) => Record<string, unknown>>> = {};

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);
const isWhole = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
const SCRAMBLE_HINTS = ['none', 'letter', 'clue'] as const;
const THEME_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const UINT32_MAX = 0xffff_ffff;

const typedLines = (value: unknown): string[] =>
  Array.isArray(value) ? value.flatMap((t) => (typeof t === 'string' && t.trim() ? [t.trim()] : [])) : [];
const fits = (value: unknown, lines: number, length: number): boolean =>
  Array.isArray(value) && value.length <= lines && value.every((t) => typeof t === 'string' && t.length <= length);

/** Reads fields with defaults, collecting an issue for each bad value. */
class Reader {
  readonly issues: SpecIssue[] = [];

  issue(path: string, message: string): void {
    this.issues.push({ path, message });
  }

  /** An issue with a value that stays in the spec as typed (`parseSpec` still loads it). */
  keptIssue(path: string, message: string): void {
    this.issues.push({ path, message, kept: true });
  }

  /** `raw[key]` when `ok` accepts it; the default when it's missing; else an issue and the default. */
  field<T>(raw: Json, key: string, path: string, fallback: T, ok: (value: unknown) => value is T, message: string): T {
    const value = raw[key];
    if (value === undefined) return fallback;
    if (ok(value)) return value;
    this.issue(path, message);
    return fallback;
  }

  oneOf<T extends string>(raw: Json, key: string, path: string, fallback: T, options: readonly T[], message: string): T {
    return this.field(raw, key, path, fallback, (v): v is T => options.includes(v as T), message);
  }

  bool(raw: Json, key: string, path: string, fallback: boolean): boolean {
    return this.field(raw, key, path, fallback, (v): v is boolean => typeof v === 'boolean', `${pathName(path)} must be true or false.`);
  }

  text(raw: Json, key: string, path: string, fallback: string, max: number, what: string): string {
    return this.field(raw, key, path, fallback, (v): v is string => typeof v === 'string' && v.length <= max, `${what} must be text of at most ${max} characters.`);
  }

  /** A nested object, or an empty one (all defaults) when missing or not an object. */
  object(raw: Json, key: string, path: string): Json {
    const value = raw[key];
    if (value === undefined) return {};
    if (isObject(value)) return value;
    this.issue(path, `${pathName(path)} must be an object.`);
    return {};
  }
}

/** The page style: absent for none ("none" reads as absent too). */
function readPageStyle(r: Reader, raw: Json): { pageStyle?: PageStyle } {
  const value = raw.pageStyle;
  if (value === undefined || value === 'none') return {};
  if (PAGE_STYLES.includes(value as PageStyle)) return { pageStyle: value as PageStyle };
  r.issue('pageStyle', `The page style must be “none”, ${PAGE_STYLES.map((s) => `“${s}”`).join(', ')}.`);
  return {};
}

/** A field named by its path (“pageNumbers.show”), for the few messages with no plainer name. */
const pathName = (path: string) => `“${path}”`;

/** What's wrong with a copyright text (too long, an unknown placeholder), or null. */
function copyrightProblem(value: unknown): string | null {
  const max = BOOK_LIMITS.copyrightText;
  if (typeof value !== 'string' || value.length > max) return `The copyright text must be text of at most ${max} characters.`;
  for (const [, name] of value.matchAll(/\{([^}]*)\}/g)) {
    if (!COPYRIGHT_PLACEHOLDERS.includes(name as (typeof COPYRIGHT_PLACEHOLDERS)[number])) {
      return `The copyright text has “{${name}}”; the placeholders are {year}, {title} and {author}.`;
    }
  }
  return null;
}

/** "a 6 × 9 in book", "an 8.5 × 11 in book", "a large-print 8.5 × 11 in book": where a message says something doesn't fit. */
export const bookSizePhrase = (spec: Pick<BookSpec, 'trim' | 'largePrint'>): string => spec.largePrint ? `a large-print ${getTrim(spec.trim).label} book` : `${withArticle(getTrim(spec.trim).label)} book`;

/**
 * The copyright text with its placeholders filled in, one string per paragraph. An empty
 * value leaves no stray space ("Copyright © 2026. All rights reserved." without an author).
 */
export function copyrightParagraphs(spec: Pick<BookSpec, 'copyrightText' | 'title' | 'author'>, year: number): string[] {
  const values: Record<(typeof COPYRIGHT_PLACEHOLDERS)[number], string> = { year: String(year), title: spec.title.trim(), author: spec.author.trim() };
  return spec.copyrightText
    .replace(/\{(year|title|author)\}/g, (_, name: keyof typeof values) => values[name])
    .split(/\r?\n/)
    .map((p) => p.replace(/[ \t]+/g, ' ').replace(/ ([.,;:!?])/g, '$1').trim())
    .filter(Boolean);
}

const PAPERS = INK_PAPERS.types.map((p) => p.id);
const TRIMS = PAPERBACK_TRIMS.trims.map((t) => t.id);

function readMix(value: unknown): SudokuLevelMix | string {
  if (!isObject(value)) return 'choose easy, medium, hard or expert, or a mix of them';
  const mix: SudokuLevelMix = {};
  let total = 0;
  for (const [level, percent] of Object.entries(value)) {
    if (!SUDOKU_LEVELS.includes(level as SudokuDifficulty)) return `“${level}” is not a level; mix easy, medium, hard and expert`;
    if (!isWhole(percent, 0, 100)) return 'each level in the mix must be a whole percentage from 0 to 100';
    if (percent > 0) mix[level as SudokuDifficulty] = percent;
    total += percent;
  }
  if (total !== 100) return `the difficulty mix must add up to 100%; it adds up to ${total}%`;
  return mix;
}

/**
 * Each section's id: its own when valid and not taken by an earlier section; otherwise
 * (with an issue for a bad or repeated one) "s1", "s2"… by position, so a spec saved
 * before ids existed keeps its puzzles, or a fresh id when that one is taken.
 */
function sectionIds(r: Reader, raws: readonly unknown[]): string[] {
  const used = new Set<string>();
  const own = raws.map((raw, i) => {
    const id = isObject(raw) ? raw.id : undefined;
    if (id === undefined) return null;
    const at = `sections[${i}].id`;
    if (typeof id !== 'string' || !SECTION_ID.test(id)) {
      r.issue(at, `Section ${i + 1}: a section id is 1 to 12 lowercase letters, digits or hyphens.`);
      return null;
    }
    if (used.has(id)) {
      r.issue(at, `Section ${i + 1}: another section already has the id “${id}”.`);
      return null;
    }
    used.add(id);
    return id;
  });
  return own.map((id, i) => {
    if (id !== null) return id;
    const fresh = used.has(`s${i + 1}`) ? newSectionId([...used].map((u) => ({ id: u }))) : `s${i + 1}`;
    used.add(fresh);
    return fresh;
  });
}

/** A section's shape; absent, or refused with `message`, the plain grid. */
function readShape(r: Reader, raw: Record<string, unknown>, at: string, message: string): ShapeId | undefined {
  if (raw.shape === undefined) return undefined;
  if (isShapeId(raw.shape)) return raw.shape;
  r.issue(`${at}.shape`, message);
  return undefined;
}

function readSection(r: Reader, raw: unknown, i: number, id: string): SectionSpec | null {
  const at = `sections[${i}]`;
  if (!isObject(raw)) {
    r.issue(at, `Section ${i + 1} must be an object.`);
    return null;
  }
  const type = raw.type;
  if (type !== 'wordsearch' && type !== 'sudoku' && type !== 'maze' && type !== 'scramble' && type !== 'fillin' && type !== 'crossword') {
    r.issue(`${at}.type`, `Section ${i + 1}: choose word search, sudoku, maze, word scramble, number fill-in or crossword.`);
    return null;
  }
  const d = defaultSection(type, id);
  const replaced = raw.replaced === undefined ? null : readReplaced(raw.replaced);
  if (raw.replaced !== undefined && replaced === null) r.issue(`${at}.replaced`, `Section ${i + 1}: the list of replaced puzzles can’t be read.`);
  const name = `Section ${i + 1} (${SECTION_TITLES[type]})`;
  const dividerLine = r.text(raw, 'dividerLine', `${at}.dividerLine`, '', BOOK_LIMITS.dividerLine, `${name}: the line on the title page`);
  const common = {
    id,
    ...(dividerLine && { dividerLine }),
    variant: r.field(raw, 'variant', `${at}.variant`, d.variant, (v): v is number => isWhole(v, 0, UINT32_MAX), `${name}: the puzzle variant must be a whole number from 0.`),
    count: r.field(raw, 'count', `${at}.count`, d.count, (v): v is number => isWhole(v, 1, BOOK_LIMITS.puzzlesPerSection), `${name}: the puzzle count must be a whole number from 1 to ${BOOK_LIMITS.puzzlesPerSection}.`),
    perPage: r.field(raw, 'perPage', `${at}.perPage`, d.perPage, (v): v is PuzzlesPerPage => PUZZLES_PER_PAGE.includes(v as PuzzlesPerPage), `${name}: puzzles per page must be 1, 2 or 4.`),
    title: r.text(raw, 'title', `${at}.title`, d.title, BOOK_LIMITS.sectionTitle, `${name}: the title`),
    ...(replaced && replaced.length > 0 && { replaced }),
  };

  if (type === 'sudoku') {
    const ds = d as SudokuSectionSpec;
    const size = r.field(raw, 'size', `${at}.size`, ds.size, (v): v is SudokuGridSize => SUDOKU_GRID_SIZES.includes(v as SudokuGridSize), `${name}: the grid size must be 9, 6 or 4.`);
    let difficulty: SudokuSectionSpec['difficulty'] = ds.difficulty;
    if (typeof raw.difficulty === 'string' && SUDOKU_LEVELS.includes(raw.difficulty as SudokuDifficulty)) difficulty = raw.difficulty as SudokuDifficulty;
    else if (raw.difficulty !== undefined) {
      const mix = readMix(raw.difficulty);
      if (typeof mix === 'string') r.issue(`${at}.difficulty`, `${name}: ${mix}.`);
      else difficulty = mix;
    }
    const order = r.oneOf(raw, 'order', `${at}.order`, ds.order, ['as-generated', 'easiest-first'] as const, `${name}: the order must be “as-generated” or “easiest-first”.`);
    if (size !== 9) {
      const offered = sudokuDifficultiesFor(size);
      const levels = typeof difficulty === 'string' ? [difficulty] : (Object.keys(difficulty) as SudokuDifficulty[]);
      if (!levels.every((l) => offered.includes(l))) {
        r.issue(`${at}.difficulty`, `${name}: ${size} × ${size} sudoku comes in easy and medium. Choose one of them, or a mix of the two.`);
      }
      if (size === 4 && common.count > BOOK_LIMITS.fourByFourPuzzles) {
        r.issue(
          `${at}.count`,
          `${name}: a 4 × 4 section holds up to ${BOOK_LIMITS.fourByFourPuzzles} puzzles. There are only ${BOOK_LIMITS.fourByFourPuzzles} different 4 × 4 grids, and no two puzzles in a section share one.`,
        );
      }
    }
    return { type, ...common, size, difficulty, order };
  }

  if (type === 'maze') {
    const audience = r.oneOf(raw, 'audience', `${at}.audience`, (d as MazeSectionSpec).audience, MAZE_AUDIENCES, `${name}: choose kids or adults.`);
    const difficulty = r.oneOf(raw, 'difficulty', `${at}.difficulty`, (d as MazeSectionSpec).difficulty, MAZE_LEVELS, `${name}: choose easy, medium or hard.`);
    const level = mazeLevel(audience, difficulty);
    const shape = readShape(r, raw, at, `${name}: the maze shape must be ${SHAPE_IDS.join(', ')}, or left out for a rectangle.`);
    const cellStyle = raw.cellStyle === 'hex' || raw.cellStyle === 'circle' ? raw.cellStyle : undefined;
    if (raw.cellStyle !== undefined && !cellStyle) r.issue(`${at}.cellStyle`, `${name}: the cell shape must be “hex” or “circle”, or left out for squares.`);
    const rings =
      cellStyle === 'circle'
        ? r.field(raw, 'rings', `${at}.rings`, mazeRings[audience][difficulty], (v): v is number => isWhole(v, MIN_CIRCLE_RINGS, MAX_MAZE_SIZE), `${name}: the number of rings must be a whole number from ${MIN_CIRCLE_RINGS} to ${MAX_MAZE_SIZE}.`)
        : undefined;
    const { minSize } = MAZE_LIMITS;
    const size = r.field(
      raw,
      'size',
      `${at}.size`,
      level.size,
      (v): v is MazeSectionSpec['size'] => isObject(v) && isWhole(v.cols, minSize, MAX_MAZE_SIZE) && isWhole(v.rows, minSize, MAX_MAZE_SIZE),
      `${name}: the maze size must be whole numbers from ${minSize} to ${MAX_MAZE_SIZE}, as { cols, rows }.`,
    );
    return {
      type,
      ...common,
      audience,
      difficulty,
      size: { cols: size.cols, rows: size.rows },
      algorithm: r.oneOf(raw, 'algorithm', `${at}.algorithm`, level.algorithm, MAZE_ALGORITHMS, `${name}: choose backtracker, wilson or prim paths.`),
      endpoints: r.oneOf(raw, 'endpoints', `${at}.endpoints`, level.endpoints, MAZE_ENDPOINTS, `${name}: Start and Finish must be “corners” or “farthest”.`),
      ...(shape && { shape }),
      ...(cellStyle && { cellStyle }),
      ...(rings !== undefined && { rings }),
    };
  }

  if (type === 'fillin') {
    const sizes = `${FILLIN_SIZES.slice(0, -1).join(', ')} or ${FILLIN_SIZES.at(-1)}`;
    return { type, ...common, size: r.field(raw, 'size', `${at}.size`, (d as FillinSectionSpec).size, (v): v is FillinSize => typeof v === 'number' && isFillinSize(v), `${name}: the grid size must be ${sizes}.`) };
  }

  if (type === 'crossword') {
    const dc = d as CrosswordSectionSpec;
    const { maxList, minWords, maxWords } = CROSSWORD_LIMITS;
    const { clueLineLength } = BOOK_LIMITS;
    let entries = dc.entries;
    if (raw.entries !== undefined) {
      entries = typedLines(raw.entries);
      // Kept as typed and reported, so saving can't lose them.
      if (!fits(raw.entries, maxList + 1, clueLineLength)) r.keptIssue(`${at}.entries`, `${name}: the list is up to ${maxList} lines of up to ${clueLineLength} characters, each “word, clue”.`);
    }
    const leftOut = Array.isArray(raw.leftOut) ? typedLines(raw.leftOut).slice(0, maxList) : [];
    return {
      type,
      ...common,
      entries,
      wordsPerPuzzle: r.field(raw, 'wordsPerPuzzle', `${at}.wordsPerPuzzle`, dc.wordsPerPuzzle, (v): v is number => isWhole(v, minWords, maxWords), `${name}: words per puzzle must be a whole number from ${minWords} to ${maxWords}.`),
      ...(leftOut.length > 0 && { leftOut }),
    };
  }

  if (type === 'scramble') {
    const ds = d as ScrambleSectionSpec;
    const words = readWords(r, raw, at, name, ds.words);
    const clues = readClues(r, raw, at, name);
    const { min, max } = BOOK_LIMITS.scrambleWords;
    return {
      type,
      ...common,
      words,
      wordsPerPuzzle: r.field(raw, 'wordsPerPuzzle', `${at}.wordsPerPuzzle`, ds.wordsPerPuzzle, (v): v is number => isWhole(v, min, max), `${name}: words per puzzle must be a whole number from ${min} to ${max}.`),
      hint: r.oneOf(raw, 'hint', `${at}.hint`, ds.hint, SCRAMBLE_HINTS, `${name}: the hint must be “none”, “letter” or “clue”.`),
      answerLines: r.bool(raw, 'answerLines', `${at}.answerLines`, ds.answerLines),
      ...(clues !== null && { clues }),
    };
  }

  const dw = d as WordSearchSectionSpec;
  const words = readWords(r, raw, at, name, dw.words);
  // Typed lines that are too long or too many are kept as typed and reported, so that
  // saving the draft or the settings file can't lose them.
  let messages: string[] = [];
  if (raw.messages !== undefined) {
    const { puzzlesPerSection, messageLength } = BOOK_LIMITS;
    messages = typedLines(raw.messages);
    if (!fits(raw.messages, puzzlesPerSection, messageLength)) {
      r.keptIssue(`${at}.messages`, `${name}: hidden messages are up to ${puzzlesPerSection} lines of up to ${messageLength} characters.`);
    }
  }
  const clues = readClues(r, raw, at, name);
  const shape = readShape(r, raw, at, `${name}: the grid shape must be ${SHAPE_IDS.join(', ')}, or left out for a square.`);
  const { min, max } = BOOK_LIMITS.words;
  return {
    type,
    ...common,
    words,
    wordsPerPuzzle: r.field(raw, 'wordsPerPuzzle', `${at}.wordsPerPuzzle`, dw.wordsPerPuzzle, (v): v is number => isWhole(v, min, max), `${name}: words per puzzle must be a whole number from ${min} to ${max}.`),
    gridSize: r.field(raw, 'gridSize', `${at}.gridSize`, dw.gridSize, (v): v is number => isWhole(v, MIN_GRID_SIZE, MAX_GRID_SIZE), `${name}: the grid size must be a whole number from ${MIN_GRID_SIZE} to ${MAX_GRID_SIZE}.`),
    difficulty: r.oneOf(raw, 'difficulty', `${at}.difficulty`, dw.difficulty, Object.keys(wordSearchPresets) as WordSearchDifficulty[], `${name}: choose easy, medium or hard.`),
    answerStyle: r.oneOf(raw, 'answerStyle', `${at}.answerStyle`, dw.answerStyle, WORD_SEARCH_ANSWER_STYLES, `${name}: the answer style must be “line” or “capsule”.`),
    ...(messages.length > 0 && { messages }),
    ...(clues !== null && { clues }),
    ...(shape && { shape }),
  };
}

/** A word puzzle's words: theme ids or the seller's own list; `fallback` when missing or bad. */
function readWords(r: Reader, raw: Json, at: string, name: string, fallback: WordSource): WordSource {
  if (raw.words === undefined) return fallback;
  const w = isObject(raw.words) ? raw.words : {};
  if (w.source === 'themes') {
    const ok = Array.isArray(w.themes) && w.themes.length >= 1 && w.themes.length <= BOOK_LIMITS.themes && w.themes.every((t) => typeof t === 'string' && THEME_ID.test(t));
    if (ok) return { source: 'themes', themes: [...(w.themes as string[])] };
    r.issue(`${at}.words.themes`, `${name}: choose 1 to ${BOOK_LIMITS.themes} word lists.`);
  } else if (w.source === 'custom') {
    const { customWords, customWordLength } = BOOK_LIMITS;
    const ok = Array.isArray(w.list) && w.list.length >= 1 && w.list.length <= customWords && w.list.every((t) => typeof t === 'string' && t.length <= customWordLength);
    if (ok) return { source: 'custom', list: [...(w.list as string[])] };
    r.issue(`${at}.words.list`, `${name}: a word list holds 1 to ${customWords} words of up to ${customWordLength} characters.`);
  } else r.issue(`${at}.words`, `${name}: the words come from theme lists or your own list.`);
  return fallback;
}

/** Clue lines, trimmed; null when there is no clue box. Over-long ones are kept as typed and reported. */
function readClues(r: Reader, raw: Json, at: string, name: string): string[] | null {
  if (raw.clues === undefined) return null;
  const { customWords, clueLineLength } = BOOK_LIMITS;
  if (!fits(raw.clues, 2 * customWords, clueLineLength)) {
    r.keptIssue(`${at}.clues`, `${name}: clues are up to ${2 * customWords} lines of up to ${clueLineLength} characters, each “word: clue”.`);
  }
  return typedLines(raw.clues);
}

/** A section's `replaced` list, or null when it isn't one. */
function readReplaced(value: unknown): ReplacedPuzzle[] | null {
  if (!Array.isArray(value) || value.length > REPLACED_LIMITS.entries) return null;
  const ok = value.every(
    (e) =>
      isObject(e) &&
      isWhole(e.puzzle, 1, BOOK_LIMITS.puzzlesPerSection) &&
      typeof e.of === 'string' &&
      /^[0-9a-z]{1,12}$/.test(e.of) &&
      Array.isArray(e.takes) &&
      e.takes.length >= 1 &&
      e.takes.length <= REPLACED_LIMITS.takes &&
      e.takes.every((t) => isWhole(t, 1, UINT32_MAX)),
  );
  // One entry per puzzle and fingerprint, or "Undo" could act on the one that isn't applied.
  if (!ok || new Set(value.map((e) => `${e.puzzle} ${e.of}`)).size !== value.length) return null;
  return (value as ReplacedPuzzle[]).map(({ puzzle, of, takes }) => ({ puzzle, of, takes: [...takes] }));
}

/** Brings an older spec up to the current version; null (with an issue) when it can't. */
function migrate(r: Reader, raw: Json): Json | null {
  const version = raw.specVersion ?? BOOK_SPEC_VERSION;
  if (!isWhole(version, 1, Number.MAX_SAFE_INTEGER)) {
    r.issue('specVersion', 'The spec version must be a whole number from 1.');
    return null;
  }
  if (version > BOOK_SPEC_VERSION) {
    r.issue('specVersion', `This book was saved by a newer version of the book builder (version ${version}). Reload the page and try again.`);
    return null;
  }
  let spec = raw;
  for (let v = version; v < BOOK_SPEC_VERSION; v++) {
    const step = SPEC_MIGRATIONS[v];
    if (!step) throw new Error(`No BookSpec migration from version ${v}.`);
    spec = step(spec);
  }
  return spec;
}

/** Reads any JSON value as a BookSpec: defaults for missing fields, an issue (and the default) for each bad one. */
/** The seller's font's file name: absent for none. */
function readTitleFont(r: Reader, raw: Json): { titleFont?: string } {
  const value = raw.titleFont;
  if (value === undefined || value === '') return {};
  if (typeof value === 'string' && value.length <= SELLER_FONT_NAME_MAX) return { titleFont: value };
  r.issue('titleFont', `The font’s file name must be text of at most ${SELLER_FONT_NAME_MAX} characters.`);
  return {};
}

export function validateBookSpec(input: unknown): { spec: BookSpec; issues: SpecIssue[] } {
  const r = new Reader();
  const d = defaultBookSpec();
  if (!isObject(input)) {
    r.issue('', 'A book spec must be a JSON object.');
    return { spec: d, issues: r.issues };
  }
  const raw = migrate(r, input);
  if (!raw) return { spec: d, issues: r.issues };

  const pageNumbers = r.object(raw, 'pageNumbers', 'pageNumbers');
  const frontMatter = r.object(raw, 'frontMatter', 'frontMatter');
  const solutions = r.object(raw, 'solutions', 'solutions');
  const { min, max } = SOLUTIONS_PER_PAGE;
  const spec: BookSpec = {
    specVersion: BOOK_SPEC_VERSION,
    seed: r.field(raw, 'seed', 'seed', d.seed, (v): v is number => isWhole(v, 0, UINT32_MAX), `The book seed must be a whole number from 0 to ${UINT32_MAX}.`),
    title: r.text(raw, 'title', 'title', d.title, BOOK_LIMITS.title, 'The title'),
    subtitle: r.text(raw, 'subtitle', 'subtitle', d.subtitle, BOOK_LIMITS.subtitle, 'The subtitle'),
    author: r.text(raw, 'author', 'author', d.author, BOOK_LIMITS.author, 'The author'),
    trim: r.field(raw, 'trim', 'trim', d.trim, (v): v is string => TRIMS.includes(v as string), `“${String(raw.trim)}” is not a KDP paperback trim size.`),
    paper: r.oneOf(raw, 'paper', 'paper', d.paper, PAPERS, `Choose one of KDP’s ink and paper types: ${PAPERS.join(', ')}.`),
    bleed: r.bool(raw, 'bleed', 'bleed', d.bleed),
    margins: r.oneOf(raw, 'margins', 'margins', d.margins, ['minimum', 'recommended'] as const, 'Margins must be “minimum” or “recommended”.'),
    largePrint: r.bool(raw, 'largePrint', 'largePrint', d.largePrint),
    largePrintAnswers: r.oneOf(raw, 'largePrintAnswers', 'largePrintAnswers', d.largePrintAnswers, ['compact', 'full'] as const, 'Large-print answers are “compact” or “full”.'),
    pageNumbers: {
      show: r.bool(pageNumbers, 'show', 'pageNumbers.show', d.pageNumbers.show),
      position: r.oneOf(pageNumbers, 'position', 'pageNumbers.position', d.pageNumbers.position, ['outside', 'centre'] as const, 'Page numbers go on the outside edge or in the centre.'),
    },
    frontMatter: {
      title: r.bool(frontMatter, 'title', 'frontMatter.title', d.frontMatter.title),
      copyright: r.bool(frontMatter, 'copyright', 'frontMatter.copyright', d.frontMatter.copyright),
      belongsTo: r.bool(frontMatter, 'belongsTo', 'frontMatter.belongsTo', d.frontMatter.belongsTo),
      howToPlay: r.bool(frontMatter, 'howToPlay', 'frontMatter.howToPlay', d.frontMatter.howToPlay),
    },
    numbering: r.oneOf(raw, 'numbering', 'numbering', d.numbering, ['global', 'per-section'] as const, 'Numbering must be “global” or “per-section”.'),
    solutions: {
      include: r.bool(solutions, 'include', 'solutions.include', d.solutions.include),
      perPage: r.field(solutions, 'perPage', 'solutions.perPage', d.solutions.perPage, (v): v is number => isWhole(v, min, max), `Solutions per page must be a whole number from ${min} to ${max}.`),
    },
    startOnRight: r.bool(raw, 'startOnRight', 'startOnRight', d.startOnRight),
    ...(r.bool(raw, 'dividerPages', 'dividerPages', false) && { dividerPages: true }),
    ...readTitleFont(r, raw),
    ...readPageStyle(r, raw),
    frontMatterNumbers: r.bool(raw, 'frontMatterNumbers', 'frontMatterNumbers', d.frontMatterNumbers),
    copyrightCredit: r.bool(raw, 'copyrightCredit', 'copyrightCredit', d.copyrightCredit),
    copyrightText: r.field(raw, 'copyrightText', 'copyrightText', d.copyrightText, (v): v is string => copyrightProblem(v) === null, copyrightProblem(raw.copyrightText) ?? ''),
    blankPageStyle: r.oneOf(raw, 'blankPageStyle', 'blankPageStyle', d.blankPageStyle, ['blank', 'notes'] as const, 'Blank pages are “blank” or “notes” pages.'),
    sections: d.sections,
  };

  if (raw.sections !== undefined) {
    if (!Array.isArray(raw.sections) || raw.sections.length === 0) {
      r.issue('sections', 'A book needs at least one puzzle section.');
    } else {
      if (raw.sections.length > BOOK_LIMITS.sections) r.issue('sections', `A book holds at most ${BOOK_LIMITS.sections} sections.`);
      const raws = raw.sections.slice(0, BOOK_LIMITS.sections);
      const ids = sectionIds(r, raws);
      const sections = raws.flatMap((s, i) => readSection(r, s, i, ids[i]!) ?? []);
      if (sections.length > 0) spec.sections = sections;
    }
  }
  return { spec, issues: r.issues };
}

/** The longest settings file `parseSpec` reads, in characters: far more than any real book needs. */
const MAX_SETTINGS_FILE = 1_000_000;

/** A spec as a settings file: the validated spec as indented JSON, `specVersion` first. */
export const serializeSpec = (spec: BookSpec): string => `${JSON.stringify(validateBookSpec(spec).spec, null, 2)}\n`;

export type ParsedSpec = { ok: true; spec: BookSpec } | { ok: false; message: string; issues?: string[] };

/**
 * Reads a settings file (`serializeSpec`'s output, or an older version's, through the
 * migrations). Unlike `validateBookSpec`, a bad value refuses the file: loading a default
 * in its place would make a different book from the one that was saved.
 */
export function parseSpec(text: string): ParsedSpec {
  const notSettings = (why: string): ParsedSpec => ({ ok: false, message: `This file isn’t a book settings file: ${why}.` });
  if (text.length > MAX_SETTINGS_FILE) return { ok: false, message: 'This file is too large to be a book settings file.' };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return notSettings('it isn’t JSON');
  }
  if (!isObject(raw) || (raw.specVersion === undefined && raw.sections === undefined)) return notSettings('it has no book settings in it');
  const { spec, issues } = validateBookSpec(raw);
  // Over-long typed lines are all in the spec: load them, and the layout says what to shorten.
  if (issues.every((i) => i.kept)) return { ok: true, spec };
  const version = issues.some((i) => i.path === 'specVersion');
  return { ok: false, message: version ? 'This file can’t be loaded:' : 'Some settings in this file can’t be used:', issues: issues.map((i) => i.message) };
}

/** "word search", "sudoku", "maze": a section's type in a sentence. */
export const typeName = (type: PuzzleKind): string => TYPE_NAMES[type];
