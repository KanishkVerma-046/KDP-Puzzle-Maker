import { checkClues, gridForm, missingClues, type ClueMap } from '@lib/clues';
import { withArticle } from '@lib/kdp';
import { characterProblem, printedTitle, shortQuote } from '@lib/printable-text';
import { clueEntries, creditDefault, fitWordSearch, printableLayout, type PrintablePageSize, type WordSearchAnswerStyle } from '@lib/pdf/fit';
import type { Direction, FillerMode, WordSearchDifficulty, WordSearchResult } from '@lib/puzzles';
// Leaf modules, not the @lib/puzzles barrel: the engines stay out of the page bundle.
import { BLOCKLIST_GRID_ONLY, BLOCKLIST_STRICT } from '@lib/puzzles/wordsearch/blocklist';
import { DIRECTIONS } from '@lib/puzzles/wordsearch/directions';
import { MAX_GRID_SIZE, MIN_GRID_SIZE } from '@lib/puzzles/wordsearch/limits';
import { blockedMessageProblem, clashInMessage, normalizeMessage } from '@lib/puzzles/wordsearch/message';
import { normalizeWord, normalizeWords } from '@lib/puzzles/wordsearch/normalize';
import { isShapeId, longestRun, SHAPE_MIN_SIZE, shapeCells, type ShapeId, SHAPE_MIN_THEME_WORDS } from '@lib/puzzles/wordsearch/shapes';
import { wordSearchPresets } from '@lib/puzzles/wordsearch/presets';
import type { JobItem } from '@lib/workers';
import { isPageSize, MAX_SEED, onOff, pageSizeLabel, parseSeed, slugify } from './generator';

export { pageSizeLabel, pageSizeOptions, parseSeed, type PageSizeOption } from './generator';

/*
 * The word search maker (/word-search-maker) as pure functions: settings and their URL
 * form, word list checks, the grid size limit from the PDF fit check, the worker job,
 * and the words the page shows. The island state lives in
 * src/components/tools/wordsearch/state.ts.
 */

export interface WordSearchMakerSettings {
  title: string;
  /** The word list the words came from (`data/wordlists/<id>.json`), or null for the visitor's own. */
  theme: string | null;
  difficulty: WordSearchDifficulty;
  /** In `DIRECTIONS` order. The level sets them; Advanced can change them. */
  directions: Direction[];
  filler: FillerMode;
  /** Square grid, rows = columns. */
  size: number;
  largePrint: boolean;
  pageSize: PrintablePageSize;
  answerPage: boolean;
  /** The credit line; null follows the page size (on for Letter and A4, off for KDP trims). */
  credit: boolean | null;
  /** The job's seed: the puzzle is seeded `deriveSeed(seed, PUZZLE_LABEL)`, like a book item. */
  seed: number;
  /** A hidden message the unused cells spell; '' for none. Typed text: never in the URL. */
  message: string;
  /**
   * Clue mode: "word: clue" lines. Present (even empty) means on, absent off; used only with
   * your own words. Typed text: never in the URL.
   */
  clues?: string;
  /** Letters only inside this shape; absent, the whole square. */
  shape?: ShapeId;
}

export const WORD_SEARCH_LIMITS = { minSize: MIN_GRID_SIZE, maxSize: MAX_GRID_SIZE, titleMax: 60, messageMax: 100, maxSeed: MAX_SEED } as const;

/** How the maker's answer page marks words (preview and PDF alike): lines, the owner's pick. */
export const MAKER_ANSWER_STYLE: WordSearchAnswerStyle = 'line';

/** The worker job's one item label; with the seed it gives the puzzle's own seed. */
export const PUZZLE_LABEL = 'puzzle';

export const LEVELS: readonly WordSearchDifficulty[] = ['easy', 'medium', 'hard'];

/** Directions and filler of a difficulty preset. */
export function settingsForLevel(difficulty: WordSearchDifficulty): Pick<WordSearchMakerSettings, 'difficulty' | 'directions' | 'filler'> {
  const preset = wordSearchPresets[difficulty];
  return { difficulty, directions: [...preset.directions], filler: preset.filler };
}

export const WORD_SEARCH_DEFAULTS: WordSearchMakerSettings = {
  title: 'Animals',
  theme: 'animals',
  ...settingsForLevel('medium'),
  size: 15,
  largePrint: false,
  pageSize: 'letter',
  answerPage: true,
  credit: null,
  seed: 2026,
  message: '',
};

/** Directions in canonical order, or null if any is unknown, repeated, or none given. */
function parseDirections(param: string): Direction[] | null {
  const parts = param.split('.');
  if (parts.length === 0 || new Set(parts).size !== parts.length) return null;
  if (!parts.every((p) => (DIRECTIONS as readonly string[]).includes(p))) return null;
  return DIRECTIONS.filter((d) => parts.includes(d));
}

const sameDirections = (a: readonly Direction[], b: readonly Direction[]) => a.length === b.length && a.every((d) => b.includes(d));

const WHOLE = /^\d+$/;

/** Reads settings from a query string; unknown or invalid values fall back one by one. */
export function parseWordSearchSearch(search: string, themeIds: readonly string[]): WordSearchMakerSettings {
  const params = new URLSearchParams(search);
  const d = WORD_SEARCH_DEFAULTS;
  const level = params.get('level');
  const difficulty = LEVELS.includes(level as WordSearchDifficulty) ? (level as WordSearchDifficulty) : d.difficulty;
  const preset = settingsForLevel(difficulty);
  const dirs = params.get('dirs');
  const filler = params.get('filler');
  const size = params.get('size') ?? '';
  const sizeNumber = Number(size);
  const theme = params.get('theme');
  const title = params.get('title');
  const page = params.get('page') ?? '';
  const shape = params.get('shape');
  return {
    ...(isShapeId(shape) && { shape }),
    title: title === null ? d.title : title.slice(0, WORD_SEARCH_LIMITS.titleMax),
    theme: theme === null ? d.theme : theme === '' ? null : themeIds.includes(theme) ? theme : d.theme,
    difficulty,
    directions: (dirs !== null && parseDirections(dirs)) || preset.directions,
    filler: filler === 'frequency' || filler === 'wordLetters' ? filler : preset.filler,
    size: WHOLE.test(size) && sizeNumber >= WORD_SEARCH_LIMITS.minSize && sizeNumber <= WORD_SEARCH_LIMITS.maxSize ? sizeNumber : d.size,
    largePrint: onOff(params.get('lp')) ?? d.largePrint,
    pageSize: isPageSize(page) ? page : d.pageSize,
    answerPage: onOff(params.get('answers')) ?? d.answerPage,
    credit: onOff(params.get('credit')),
    seed: parseSeed(params.get('seed') ?? '') ?? d.seed,
    message: d.message,
  };
}

/** The query string for the settings: what differs from the defaults (and the level's preset), seed always; never typed text. */
export function wordSearchSearch(s: WordSearchMakerSettings): string {
  const d = WORD_SEARCH_DEFAULTS;
  const preset = settingsForLevel(s.difficulty);
  const params = new URLSearchParams();
  if (s.theme !== d.theme) params.set('theme', s.theme ?? '');
  if (s.difficulty !== d.difficulty) params.set('level', s.difficulty);
  if (!sameDirections(s.directions, preset.directions)) params.set('dirs', DIRECTIONS.filter((x) => s.directions.includes(x)).join('.'));
  if (s.filler !== preset.filler) params.set('filler', s.filler);
  if (s.size !== d.size) params.set('size', String(s.size));
  if (s.shape) params.set('shape', s.shape);
  if (s.largePrint) params.set('lp', 'on');
  if (s.pageSize !== d.pageSize) params.set('page', s.pageSize);
  if (!s.answerPage) params.set('answers', 'off');
  if (s.credit !== null) params.set('credit', s.credit ? 'on' : 'off');
  params.set('seed', String(s.seed));
  return `?${params}`;
}

/** Clue mode is on and in use: the theme lists have no clues. */
export const cluesOn = (s: Pick<WordSearchMakerSettings, 'theme' | 'clues'>): boolean => s.theme === null && s.clues !== undefined;

/** The clue of each word, or undefined outside clue mode. */
export function makerClues(s: WordSearchMakerSettings, words: readonly string[]): ClueMap | undefined {
  return cluesOn(s) ? checkClues(words, s.clues!.split(/\r?\n/), s.largePrint).map : undefined;
}

/** One word or phrase per line, trimmed; blank lines skipped. */
export const parseWordList = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

export interface WordIssue {
  /** The entry as typed ('' for a problem with the whole list). */
  word: string;
  message: string;
}

export interface WordListCheck {
  ok: boolean;
  errors: WordIssue[];
  /** Fine to generate, but worth knowing (contained words, palindromes, folded accents). */
  warnings: string[];
}

/** Engine messages quote with straight quotes; the page uses curly ones. */
const curly = (text: string) => text.replace(/"([^"]*)"/g, '“$1”');

/** The longest word these settings' grid can hold: its side, or in a shape its longest line. */
export function longestLine({ size, shape, directions }: { size: number; shape?: ShapeId | undefined; directions?: readonly Direction[] | undefined }): number {
  // A grid too small to show the shape has its own message (shapeProblem).
  if (!shape || size < SHAPE_MIN_SIZE[shape]) return size;
  return longestRun(shape, size, directions?.length ? directions : DIRECTIONS);
}

/** Every problem in the word list for a `size` × `size` grid, one per word, in list order. */
export function checkWordList(
  words: readonly string[],
  { size, largePrint = false, shape, directions }: { size: number; largePrint?: boolean; shape?: ShapeId | undefined; directions?: readonly Direction[] | undefined },
): WordListCheck {
  const room = longestLine({ size, shape, directions });
  if (words.length === 0) return { ok: false, errors: [{ word: '', message: 'Add at least one word, one per line.' }], warnings: [] };
  const errors: WordIssue[] = [];
  const seen = new Map<string, string>();
  const valid: string[] = [];
  for (const word of words) {
    const quoted = shortQuote(word);
    let grid: string;
    try {
      grid = normalizeWord(word).word;
    } catch (error) {
      const bad = /contains "(.+?)"/.exec((error as Error).message)?.[1];
      errors.push({
        word,
        message: bad
          ? `“${quoted}” has “${bad}”: use letters only (accents, spaces, hyphens and apostrophes are fine).`
          : `“${quoted}” is too short: words need at least 3 letters.`,
      });
      continue;
    }
    const first = seen.get(grid);
    if (first !== undefined) {
      errors.push({ word, message: `“${quoted}” repeats “${shortQuote(first)}”: remove one.` });
      continue;
    }
    seen.set(grid, word);
    if (BLOCKLIST_STRICT.some((b) => grid.includes(b))) {
      errors.push({ word, message: `“${quoted}” can’t be used: it is on the blocklist.` });
    } else if (grid.length > room) {
      const what = shape ? `${size} × ${size} ${shape} grid, whose longest line holds ${room}` : `${size} × ${size} grid`;
      errors.push({ word, message: `“${quoted}” has ${grid.length} letters, too long for a ${what}.` });
    } else {
      // Accented letters beyond the fonts' glyphs pass the grid check but can't go in the word bank.
      const problem = characterProblem(`“${quoted}”`, word, largePrint);
      if (problem) errors.push({ word, message: problem });
      else valid.push(word);
    }
  }
  const warnings = valid.length > 0 ? normalizeWords(valid).warnings.map((w) => curly(w.replace(/"([^"]*)"/g, (_, quoted: string) => `"${shortQuote(quoted)}"`))) : [];
  return { ok: errors.length === 0, errors, warnings };
}

export interface EngineErrorText {
  title: string;
  message: string;
  /** Words that didn't fit, when that's the problem. */
  words: string[];
}

/**
 * Why the chosen shape can't be drawn at this grid size on this page (`limit`: the largest
 * grid the page holds), or null. The size is never changed to suit a shape.
 */
export function shapeProblem({ shape, size }: Pick<WordSearchMakerSettings, 'shape' | 'size'>, limit: number | null): string | null {
  if (!shape || limit === null) return null;
  const min = SHAPE_MIN_SIZE[shape];
  if (limit < min) return `This page holds at most a ${limit} × ${limit} grid with these words, and the ${shape} shape needs ${min} × ${min}. Choose a larger page or fewer words, or the square shape.`;
  return size < min ? `The ${shape} shape needs a grid of at least ${min} × ${min}. Choose a larger grid size, or the square shape.` : null;
}

/** The engine's error in the page's words; for unplaced words, which ones and what to change. */
export function describeEngineError(message: string, { size, shape }: { size: number; shape?: ShapeId | undefined }): EngineErrorText {
  const grid = `${size} × ${size}${shape ? ` ${shape}` : ''}`;
  const short = /^The hidden message has (\d+) letters, but .+ leaves only (\d+) cells free/.exec(message);
  if (short) {
    const [, needed, free] = short.map(Number) as [number, number, number];
    return {
      title: 'The hidden message doesn’t fit',
      message: `It has ${needed} letters, but this ${grid} puzzle leaves at most ${free} cells free of words. Shorten it by ${needed - free} ${needed - free === 1 ? 'letter' : 'letters'}, use a larger grid or fewer words, or press New puzzle for another layout.`,
      words: [],
    };
  }
  const missing = /These words did not fit: (.+?)\. Try/.exec(message)?.[1];
  if (missing) {
    const words = missing.split(', ');
    const n = words.length;
    return {
      title: `${n} ${n === 1 ? 'word doesn’t' : 'words don’t'} fit a ${grid} grid`,
      message: `Try a larger grid, remove some words, ${shape ? 'choose the square shape, ' : ''}or press New puzzle for another layout.`,
      words,
    };
  }
  return { title: 'This word search can’t be made', message: curly(message), words: [] };
}

interface PageSpec {
  pageSize: PrintablePageSize;
  largePrint: boolean;
  title: string;
  /** Word bank entries (display forms). */
  words: readonly string[];
  answerPage: boolean;
  credit: boolean | null;
}

/**
 * The largest square grid (up to 25) that fits the puzzle page and, if included, the
 * answer page at the minimum letter size, with this title and word bank; null when not
 * even 10 × 10 fits. The grid size range stops here, so no size the PDF refuses is offered.
 */
export function gridLimit({ pageSize, largePrint, title, words, answerPage, credit }: PageSpec): number | null {
  const withCredit = credit ?? creditDefault(pageSize);
  let limit: number = WORD_SEARCH_LIMITS.maxSize;
  for (const page of answerPage ? ([1, 2] as const) : ([1] as const)) {
    const { box } = printableLayout(pageSize, { page, credit: withCredit, largePrint });
    const mode = page === 2 ? 'answer' : 'puzzle';
    // No words yet: no word bank (it needs at least one entry).
    const heading = printedTitle(title, largePrint);
    const { largest } = fitWordSearch(box, { rows: limit, cols: limit, words }, { largePrint, mode, wordBank: words.length > 0, ...(heading && { title: heading }) });
    if (!largest) return null;
    limit = Math.min(limit, largest.rows, largest.cols);
  }
  return limit >= WORD_SEARCH_LIMITS.minSize ? limit : null;
}

/** A problem with the title on this page (too long for the heading), or null. */
export function titleProblem({ pageSize, largePrint, title, credit }: Pick<PageSpec, 'pageSize' | 'largePrint' | 'title' | 'credit'>): string | null {
  if (!title) return null;
  const characters = characterProblem('The title', title, largePrint);
  if (characters) return characters;
  const { box } = printableLayout(pageSize, { page: 1, credit: credit ?? creditDefault(pageSize), largePrint });
  const fit = fitWordSearch(box, { rows: 10, cols: 10, words: [] }, { largePrint, title, mode: 'answer', wordBank: false });
  return !fit.ok && fit.error.startsWith('The heading') ? `This title is too long for ${largePrint ? `a large-print ${pageSizeLabel(pageSize)}` : withArticle(pageSizeLabel(pageSize))} page. Shorten it.` : null;
}

/** Why the grid size stops where it does, or null when every size fits. */
export function gridLimitNote({ pageSize, largePrint, limit }: { pageSize: PrintablePageSize; largePrint: boolean; limit: number | null }): string | null {
  if (limit === WORD_SEARCH_LIMITS.maxSize) return null;
  const page = `${largePrint ? 'Large print on ' : ''}${pageSizeLabel(pageSize)}`;
  if (limit === null) return `${page} is too small for a word search with this word list. Choose a larger page or fewer words.`;
  return `${page} fits up to ${limit} × ${limit} with this word list.`;
}

/** "animals-word-search.pdf" from the title; "word-search.pdf" without one. */
export function pdfFileName(title: string): string {
  const slug = slugify(title).replace(/-?word-search$/, '');
  return slug ? `${slug}-word-search.pdf` : 'word-search.pdf';
}

/** The smallest choice of theme words the grid size limit is worked out for. */
const THEME_LIMIT_WORDS = 12;

/**
 * How many words a theme puzzle takes when its whole list can't go in (F-020), most first:
 * the first count the page's word bank holds and the grid can place. The later, smaller ones
 * are for small grids and large print on small pages; 10 and 8 are only for the few seeds
 * where 12 words can't be placed, and don't move the size limit.
 */
export const THEME_WORD_COUNTS = [24, 22, 20, 18, 16, 14, THEME_LIMIT_WORDS, 10, 8] as const;
const SHAPE_WORD_COUNTS = [7, 6, SHAPE_MIN_THEME_WORDS] as const;

/** The longest theme lists the default 15 × 15 grid takes whole have this many words. */
const WHOLE_THEME_WORDS = 26;

/** A theme word's letters in the grid. */
const gridLength = (word: string) => normalizeWord(word).word.length;
const longestFirst = (words: readonly string[]) => [...words].sort((a, b) => gridLength(b) - gridLength(a));

/**
 * The theme words short enough for a line of `longest` cells (the grid's side, or a shape's
 * longest line). Theme lists only: typed words are all used, or named.
 */
export const themeWords = (words: readonly string[], longest: number): string[] => words.filter((word) => gridLength(word) <= longest);

/**
 * `gridLimit` for a theme. A list the default grid takes whole keeps its own limit wherever the
 * page holds it, so those puzzles stay as they were; a longer one (or a page too small for the
 * list) goes by the smallest word count, since its puzzle takes only some of the words.
 */
export function themeGridLimit(page: Omit<PageSpec, 'words'>, words: readonly string[]): number | null {
  const whole = words.length <= WHOLE_THEME_WORDS ? gridLimit({ ...page, words }) : null;
  return whole ?? gridLimit({ ...page, words: longestFirst(words).slice(0, THEME_LIMIT_WORDS) });
}

/**
 * The worker job item for these settings and words. A theme's words go in whole when the page
 * and the grid take them all, as before; else a seeded choice of `THEME_WORD_COUNTS` of them.
 */
export function wordSearchJobItem(s: WordSearchMakerSettings, words: string[]): Extract<JobItem, { kind: 'wordsearch' }> {
  const message = s.message.trim();
  const options = { words, size: s.size, directions: [...s.directions], filler: s.filler, ...(message && { message }), ...(s.shape && { shape: s.shape }) };
  if (s.theme === null) return { kind: 'wordsearch', label: PUZZLE_LABEL, options };
  /** The page takes a word bank of these words beside a grid of this size. */
  const holds = (bank: readonly string[]) => (gridLimit({ ...s, words: bank }) ?? 0) >= s.size;
  const longest = longestFirst(words);
  // A shape can go lower: some theme words and seeds leave room for only a few (R18).
  const offered: readonly number[] = s.shape ? [...THEME_WORD_COUNTS, ...SHAPE_WORD_COUNTS] : THEME_WORD_COUNTS;
  const counts = offered.filter((n) => n < words.length && holds(longest.slice(0, n)));
  const [first, ...rest] = counts;
  if (first === undefined) return { kind: 'wordsearch', label: PUZZLE_LABEL, options };
  const fallback = holds(words) ? { fallbackWordCounts: counts } : { wordCount: first, fallbackWordCounts: rest };
  return { kind: 'wordsearch', label: PUZZLE_LABEL, options: { ...options, ...fallback } };
}

/**
 * A problem with the hidden message by itself or on this page, or null. Whether the grid
 * leaves it enough cells is only known once the words are placed (the engine says).
 */
export function messageProblem(s: WordSearchMakerSettings, words: readonly string[]): string | null {
  const text = s.message.trim();
  if (!text) return null;
  let parsed;
  try {
    parsed = normalizeMessage(text);
  } catch (error) {
    return curly((error as Error).message);
  }
  const blocked = blockedMessageProblem(parsed, { strict: BLOCKLIST_STRICT, gridOnly: BLOCKLIST_GRID_ONLY });
  if (blocked) return blocked;
  const characters = characterProblem('The hidden message', parsed.display, s.largePrint);
  if (characters) return characters;
  const shape = s.shape && s.size >= SHAPE_MIN_SIZE[s.shape] ? s.shape : undefined;
  const cells = shape ? shapeCells(shape, s.size) : s.size * s.size;
  if (parsed.letters.length > cells) return `The hidden message has ${parsed.letters.length} letters, more than the ${cells} cells of a ${s.size} × ${s.size}${shape ? ` ${shape}` : ''} grid. Shorten it.`;
  // In clue mode the clue check fits the whole page, message included.
  if (cluesOn(s)) return null;
  // The page: the grid size is never changed to make room for the message.
  const withCredit = s.credit ?? creditDefault(s.pageSize);
  for (const page of s.answerPage ? ([1, 2] as const) : ([1] as const)) {
    const { box } = printableLayout(s.pageSize, { page, credit: withCredit, largePrint: s.largePrint });
    const spec = { rows: s.size, cols: s.size, words };
    const options = { largePrint: s.largePrint, mode: page === 2 ? 'answer' : 'puzzle', wordBank: words.length > 0, ...(printedTitle(s.title, s.largePrint) && { title: s.title }) } as const;
    const without = fitWordSearch(box, spec, options);
    const withIt = fitWordSearch(box, { ...spec, message: text }, options);
    if (without.ok && !withIt.ok) return `With this message the puzzle doesn’t fit the page. Shorten the message, use a smaller grid or choose a larger page.`;
  }
  return null;
}

/**
 * Why clue mode can't print yet, or null: words without a clue, a bad clue, or clues that
 * don't fit the page. The grid size is never changed to make room for them.
 */
export function cluesProblem(s: WordSearchMakerSettings, words: readonly string[]): string | null {
  if (!cluesOn(s) || words.length === 0) return null;
  const { map, errors, missing } = checkClues(words, s.clues!.split(/\r?\n/), s.largePrint);
  if (errors.length > 0) return errors.join(' ');
  if (missing.length > 0) return missingClues(missing);
  const clued = words.filter((word) => map[gridForm(word) ?? ''] !== undefined);
  const message = s.message.trim();
  const withCredit = s.credit ?? creditDefault(s.pageSize);
  for (const page of s.answerPage ? ([1, 2] as const) : ([1] as const)) {
    const { box } = printableLayout(s.pageSize, { page, credit: withCredit, largePrint: s.largePrint });
    const fit = fitWordSearch(
      box,
      { rows: s.size, cols: s.size, words: clued, clues: { entries: clueEntries(clued, map) }, ...(message && { message }) },
      { largePrint: s.largePrint, mode: page === 2 ? 'answer' : 'puzzle', ...(printedTitle(s.title, s.largePrint) && { title: s.title }) },
    );
    if (!fit.ok) {
      const what = page === 2 ? 'the answer page' : 'the page';
      const too = message ? ', shorten the hidden message' : '';
      return `With these clues the puzzle doesn’t fit ${what}. Shorten the clues, remove some words${too}, use a smaller grid or choose a larger page.`;
    }
  }
  return null;
}

/** Listed words that also read along the message: a solver may find them there. */
export function messageWarnings(message: string, words: readonly string[]): string[] {
  let letters: string;
  try {
    ({ letters } = normalizeMessage(message));
  } catch {
    return [];
  }
  return words.flatMap((word) => {
    let grid: string;
    try {
      grid = normalizeWord(word).word;
    } catch {
      return [];
    }
    const clash = clashInMessage(letters, grid);
    return clash ? [`“${shortQuote(word)}” also reads ${clash === 'backwards' ? 'backwards ' : ''}inside the hidden message, so solvers may find it there instead.`] : [];
  });
}

/** Cells no word uses in this puzzle: the most its hidden message can take. */
export function freeCells({ grid, placements }: Pick<WordSearchResult, 'grid' | 'placements'>): number {
  const used = new Set(placements.flatMap((p) => p.cells.map((c) => `${c.row},${c.col}`)));
  // '' is a cell outside a shaped grid.
  return grid.reduce((n, row) => n + row.filter((letter) => letter !== '').length, 0) - used.size;
}

/** "12 letters. The puzzle shown leaves 90 cells free." under the message field; null without a message. */
export function messageCount(message: string, result: Pick<WordSearchResult, 'grid' | 'placements'> | null): string | null {
  let n: number;
  try {
    n = normalizeMessage(message).letters.length;
  } catch {
    return null;
  }
  const letters = `${n} ${n === 1 ? 'letter' : 'letters'}.`;
  return result ? `${letters} The puzzle shown leaves ${freeCells(result)} cells free of words.` : letters;
}

/** One line for screen readers: size and words. */
export function wordSearchSummary(result: WordSearchResult, { clues, answers = false }: { clues?: ClueMap | undefined; answers?: boolean } = {}): string {
  const rows = result.grid.length;
  const cols = result.grid[0]?.length ?? 0;
  const words = result.placements.map((p) => p.display);
  const hidden = result.settings?.message;
  const note = hidden ? ` With a hidden message of ${normalizeMessage(hidden).letters.length} letters.` : '';
  const shape = result.settings?.shape;
  const size = `${rows} × ${cols} ${shape ? `${shape}-shaped ` : ''}grid`;
  if (clues) {
    // What the page shows: the clues, with their words only on the answer page.
    const listed = clueEntries(words, clues).map(({ word, clue }, i) => `${i + 1}. ${answers ? `${word}: ` : ''}${clue.replace(/[.;]+$/, '') || 'no clue yet'}`);
    return `Word search, ${size}, ${words.length} ${words.length === 1 ? 'clue' : 'clues'}: ${listed.join('; ')}.${note}`;
  }
  return `Word search, ${size}, ${words.length} ${words.length === 1 ? 'word' : 'words'}: ${words.join(', ')}.${note}`;
}

/** The grid as text, one row per line, letters spaced; a cell outside a shape is a blank. */
export const gridAsText = (grid: readonly (readonly string[])[]): string[] => grid.map((row) => row.map((letter) => letter || ' ').join(' '));
