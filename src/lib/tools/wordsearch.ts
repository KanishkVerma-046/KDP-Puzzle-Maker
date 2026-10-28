import { PAPERBACK_TRIMS, getTrim } from '@lib/kdp';
import { creditDefault, fitWordSearch, isHomeSize, printableLayout, type PrintablePageSize, type WordSearchAnswerStyle } from '@lib/pdf/fit';
import type { Direction, FillerMode, WordSearchDifficulty, WordSearchResult } from '@lib/puzzles';
// Leaf modules, not the @lib/puzzles barrel: the engines stay out of the page bundle.
import { BLOCKLIST_STRICT } from '@lib/puzzles/wordsearch/blocklist';
import { DIRECTIONS } from '@lib/puzzles/wordsearch/directions';
import { MAX_GRID_SIZE, MIN_GRID_SIZE } from '@lib/puzzles/wordsearch/limits';
import { normalizeWord, normalizeWords } from '@lib/puzzles/wordsearch/normalize';
import { wordSearchPresets } from '@lib/puzzles/wordsearch/presets';
import type { JobItem } from '@lib/workers';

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
}

export const WORD_SEARCH_LIMITS = { minSize: MIN_GRID_SIZE, maxSize: MAX_GRID_SIZE, titleMax: 60, maxSeed: 0xffffffff } as const;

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
};

const TRIM_IDS = new Set(PAPERBACK_TRIMS.trims.map((t) => t.id));
const isPageSize = (value: string): boolean => isHomeSize(value) || TRIM_IDS.has(value);

/** Directions in canonical order, or null if any is unknown, repeated, or none given. */
function parseDirections(param: string): Direction[] | null {
  const parts = param.split('.');
  if (parts.length === 0 || new Set(parts).size !== parts.length) return null;
  if (!parts.every((p) => (DIRECTIONS as readonly string[]).includes(p))) return null;
  return DIRECTIONS.filter((d) => parts.includes(d));
}

const sameDirections = (a: readonly Direction[], b: readonly Direction[]) => a.length === b.length && a.every((d) => b.includes(d));

const WHOLE = /^\d+$/;

/** A seed from text: a whole number 0–4294967295, else null. */
export function parseSeed(text: string): number | null {
  const t = text.trim();
  if (!WHOLE.test(t) || t.length > 10) return null;
  const n = Number(t);
  return n <= WORD_SEARCH_LIMITS.maxSeed ? n : null;
}

const onOff = (value: string | null): boolean | null => (value === 'on' ? true : value === 'off' ? false : null);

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
  return {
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
  };
}

/** The query string for the settings: what differs from the defaults (and the level's preset), seed always. */
export function wordSearchSearch(s: WordSearchMakerSettings): string {
  const d = WORD_SEARCH_DEFAULTS;
  const preset = settingsForLevel(s.difficulty);
  const params = new URLSearchParams();
  if (s.title !== d.title) params.set('title', s.title);
  if (s.theme !== d.theme) params.set('theme', s.theme ?? '');
  if (s.difficulty !== d.difficulty) params.set('level', s.difficulty);
  if (!sameDirections(s.directions, preset.directions)) params.set('dirs', DIRECTIONS.filter((x) => s.directions.includes(x)).join('.'));
  if (s.filler !== preset.filler) params.set('filler', s.filler);
  if (s.size !== d.size) params.set('size', String(s.size));
  if (s.largePrint) params.set('lp', 'on');
  if (s.pageSize !== d.pageSize) params.set('page', s.pageSize);
  if (!s.answerPage) params.set('answers', 'off');
  if (s.credit !== null) params.set('credit', s.credit ? 'on' : 'off');
  params.set('seed', String(s.seed));
  return `?${params}`;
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

/** Every problem in the word list for a `size` × `size` grid, one per word, in list order. */
export function checkWordList(words: readonly string[], { size }: { size: number }): WordListCheck {
  if (words.length === 0) return { ok: false, errors: [{ word: '', message: 'Add at least one word, one per line.' }], warnings: [] };
  const errors: WordIssue[] = [];
  const seen = new Map<string, string>();
  const valid: string[] = [];
  for (const word of words) {
    let grid: string;
    try {
      grid = normalizeWord(word).word;
    } catch (error) {
      const bad = /contains "(.+?)"/.exec((error as Error).message)?.[1];
      errors.push({
        word,
        message: bad
          ? `“${word}” has “${bad}”: use letters only (accents, spaces, hyphens and apostrophes are fine).`
          : `“${word}” is too short: words need at least 3 letters.`,
      });
      continue;
    }
    const first = seen.get(grid);
    if (first !== undefined) {
      errors.push({ word, message: `“${word}” repeats “${first}”: remove one.` });
      continue;
    }
    seen.set(grid, word);
    if (BLOCKLIST_STRICT.some((b) => grid.includes(b))) {
      errors.push({ word, message: `“${word}” can’t be used: it is on the blocklist.` });
    } else if (grid.length > size) {
      errors.push({ word, message: `“${word}” has ${grid.length} letters, too long for a ${size} × ${size} grid.` });
    } else {
      valid.push(word);
    }
  }
  const warnings = valid.length > 0 ? normalizeWords(valid).warnings.map(curly) : [];
  return { ok: errors.length === 0, errors, warnings };
}

export interface EngineErrorText {
  title: string;
  message: string;
  /** Words that didn't fit, when that's the problem. */
  words: string[];
}

/** The engine's error in the page's words; for unplaced words, which ones and what to change. */
export function describeEngineError(message: string, { size }: { size: number }): EngineErrorText {
  const missing = /These words did not fit: (.+?)\. Try/.exec(message)?.[1];
  if (missing) {
    const words = missing.split(', ');
    const n = words.length;
    return {
      title: `${n} ${n === 1 ? 'word doesn’t' : 'words don’t'} fit a ${size} × ${size} grid`,
      message: 'Try a larger grid, remove some words, or press New puzzle for another layout.',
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
    const { largest } = fitWordSearch(box, { rows: limit, cols: limit, words }, { largePrint, mode, wordBank: words.length > 0, ...(title && { title }) });
    if (!largest) return null;
    limit = Math.min(limit, largest.rows, largest.cols);
  }
  return limit >= WORD_SEARCH_LIMITS.minSize ? limit : null;
}

/** A problem with the title on this page (too long for the heading), or null. */
export function titleProblem({ pageSize, largePrint, title, credit }: Pick<PageSpec, 'pageSize' | 'largePrint' | 'title' | 'credit'>): string | null {
  if (!title) return null;
  const { box } = printableLayout(pageSize, { page: 1, credit: credit ?? creditDefault(pageSize), largePrint });
  const fit = fitWordSearch(box, { rows: 10, cols: 10, words: [] }, { largePrint, title, mode: 'answer', wordBank: false });
  return !fit.ok && fit.error.startsWith('The heading') ? `This title is too long for ${pageSizeLabel(pageSize)}${largePrint ? ' in large print' : ''}. Shorten it.` : null;
}

export function pageSizeLabel(pageSize: PrintablePageSize): string {
  if (pageSize === 'letter') return 'Letter';
  if (pageSize === 'a4') return 'A4';
  return getTrim(pageSize).label;
}

/** Why the grid size stops where it does, or null when every size fits. */
export function gridLimitNote({ pageSize, largePrint, limit }: { pageSize: PrintablePageSize; largePrint: boolean; limit: number | null }): string | null {
  if (limit === WORD_SEARCH_LIMITS.maxSize) return null;
  const page = `${largePrint ? 'Large print on ' : ''}${pageSizeLabel(pageSize)}`;
  if (limit === null) return `${page} is too small for a word search with this word list. Choose a larger page or fewer words.`;
  return `${page} fits up to ${limit} × ${limit} with this word list.`;
}

export type PageSizeOption = { value: string; label: string } | { label: string; options: { value: string; label: string }[] };

/** Letter, A4, then every KDP trim under "KDP book sizes". */
export function pageSizeOptions(): PageSizeOption[] {
  return [
    { value: 'letter', label: 'Letter (8.5 × 11 in)' },
    { value: 'a4', label: 'A4 (210 × 297 mm)' },
    { label: 'KDP book sizes', options: PAPERBACK_TRIMS.trims.map((t) => ({ value: t.id, label: t.label })) },
  ];
}

/** "animals-word-search.pdf" from the title; "word-search.pdf" without one. */
export function pdfFileName(title: string): string {
  const slug = title
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-?word-search$/, '');
  return slug ? `${slug}-word-search.pdf` : 'word-search.pdf';
}

/** The worker job item for these settings and words. */
export function wordSearchJobItem(s: WordSearchMakerSettings, words: string[]): Extract<JobItem, { kind: 'wordsearch' }> {
  return { kind: 'wordsearch', label: PUZZLE_LABEL, options: { words, size: s.size, directions: [...s.directions], filler: s.filler } };
}

/** One line for screen readers: size and words. */
export function wordSearchSummary(result: WordSearchResult): string {
  const rows = result.grid.length;
  const cols = result.grid[0]?.length ?? 0;
  const words = result.placements.map((p) => p.display);
  return `Word search, ${rows} × ${cols} grid, ${words.length} ${words.length === 1 ? 'word' : 'words'}: ${words.join(', ')}.`;
}

/** The grid as text, one row per line, letters spaced. */
export const gridAsText = (grid: readonly (readonly string[])[]): string[] => grid.map((row) => row.join(' '));
