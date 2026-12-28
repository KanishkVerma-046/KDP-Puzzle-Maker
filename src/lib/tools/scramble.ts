import { checkClues, missingClues, type ClueMap } from '@lib/clues';
import { characterProblem, printedTitle, shortQuote } from '@lib/printable-text';
import {
  creditDefault,
  fitScramblePage,
  isSheetCount,
  printableLayout,
  scrambleAnswer,
  scramblePool,
  SHEET_COUNTS,
  type PrintablePageSize,
  type ScrambleHint,
  type SheetCount,
} from '@lib/pdf/fit';
import type { ScrambleResult } from '@lib/puzzles';
// Leaf modules, not the @lib/puzzles barrel: the engine stays out of the page bundle.
import { MAX_SCRAMBLE_LETTERS } from '@lib/puzzles/scramble/limits';
import { BLOCKLIST_STRICT } from '@lib/puzzles/wordsearch/blocklist';
import { normalizeWord } from '@lib/puzzles/wordsearch/normalize';
import type { JobItem } from '@lib/workers';
import { isPageSize, onOff, parseSeed, slugify } from './generator';

export { pageSizeLabel, pageSizeOptions, parseSeed, type PageSizeOption } from './generator';

/*
 * The word scramble maker (/word-scramble-maker) as pure functions: settings and their URL
 * form, word list checks, the fit check and what would make a refused page fit, the worker
 * job, and the words the page shows. The island state lives in
 * src/components/tools/scramble/state.ts.
 */

export interface ScrambleMakerSettings {
  title: string;
  /** The word list the words came from (`data/wordlists/<id>.json`), or null for the visitor's own. */
  theme: string | null;
  /** Words in each puzzle. */
  words: number;
  puzzles: number;
  perPage: SheetCount;
  hint: ScrambleHint;
  answerLines: boolean;
  answerPage: boolean;
  largePrint: boolean;
  pageSize: PrintablePageSize;
  /** The credit line; null follows the page size. */
  credit: boolean | null;
  seed: number;
  /** "word: clue" lines for the clue hint. Typed text: never in the URL. */
  clues: string;
}

export const SCRAMBLE_LIMITS = { minWords: 3, maxWords: 30, maxPuzzles: 50, titleMax: 60 } as const;
export const HINTS: readonly ScrambleHint[] = ['none', 'letter', 'clue'];
export const PER_PAGE_COUNTS = SHEET_COUNTS;

export const SCRAMBLE_DEFAULTS: ScrambleMakerSettings = {
  title: 'Animals',
  theme: 'animals',
  words: 10,
  puzzles: 1,
  perPage: 1,
  hint: 'none',
  answerLines: true,
  answerPage: true,
  largePrint: false,
  pageSize: 'letter',
  credit: null,
  seed: 2026,
  clues: '',
};

const whole = (text: string | null, min: number, max: number): number | null => {
  if (text === null || !/^\d{1,4}$/.test(text)) return null;
  const n = Number(text);
  return n >= min && n <= max ? n : null;
};

/** Reads settings from a query string; unknown or invalid values fall back one by one. */
export function parseScrambleSearch(search: string, themeIds: readonly string[]): ScrambleMakerSettings {
  const params = new URLSearchParams(search);
  const d = SCRAMBLE_DEFAULTS;
  const theme = params.get('theme');
  const title = params.get('title');
  const page = params.get('page') ?? '';
  const per = Number(params.get('per'));
  const hint = params.get('hint') as ScrambleHint;
  return {
    title: title === null ? d.title : title.slice(0, SCRAMBLE_LIMITS.titleMax),
    theme: theme === null ? d.theme : theme === '' ? null : themeIds.includes(theme) ? theme : d.theme,
    words: whole(params.get('words'), SCRAMBLE_LIMITS.minWords, SCRAMBLE_LIMITS.maxWords) ?? d.words,
    puzzles: whole(params.get('puzzles'), 1, SCRAMBLE_LIMITS.maxPuzzles) ?? d.puzzles,
    perPage: isSheetCount(per) ? per : d.perPage,
    hint: HINTS.includes(hint) ? hint : d.hint,
    answerLines: onOff(params.get('lines')) ?? d.answerLines,
    answerPage: onOff(params.get('answers')) ?? d.answerPage,
    largePrint: onOff(params.get('lp')) ?? d.largePrint,
    pageSize: isPageSize(page) ? page : d.pageSize,
    credit: onOff(params.get('credit')),
    seed: parseSeed(params.get('seed') ?? '') ?? d.seed,
    clues: d.clues,
  };
}

/** The query string for the settings: what differs from the defaults, seed always; never typed text. */
export function scrambleSearch(s: ScrambleMakerSettings): string {
  const d = SCRAMBLE_DEFAULTS;
  const params = new URLSearchParams();
  if (s.theme !== d.theme) params.set('theme', s.theme ?? '');
  if (s.words !== d.words) params.set('words', String(s.words));
  if (s.puzzles !== d.puzzles) params.set('puzzles', String(s.puzzles));
  if (s.perPage !== d.perPage) params.set('per', String(s.perPage));
  if (s.hint !== d.hint) params.set('hint', s.hint);
  if (!s.answerLines) params.set('lines', 'off');
  if (!s.answerPage) params.set('answers', 'off');
  if (s.largePrint) params.set('lp', 'on');
  if (s.pageSize !== d.pageSize) params.set('page', s.pageSize);
  if (s.credit !== null) params.set('credit', s.credit ? 'on' : 'off');
  params.set('seed', String(s.seed));
  return `?${params}`;
}

export interface WordIssue {
  word: string;
  message: string;
}

/** Every problem in the word list, one per word, in list order, and the words that are fine. */
export function checkScrambleWords(words: readonly string[], largePrint: boolean, { printable = true } = {}): { errors: WordIssue[]; valid: string[] } {
  if (words.length === 0) return { errors: [{ word: '', message: 'Add at least 3 words, one per line.' }], valid: [] };
  const errors: WordIssue[] = [];
  const valid: string[] = [];
  const seen = new Map<string, string>();
  for (const word of words) {
    const quoted = shortQuote(word);
    const bad = (message: string) => errors.push({ word, message });
    let letters: string;
    try {
      letters = normalizeWord(word).word;
    } catch (error) {
      const char = /contains "(.+?)"/.exec((error as Error).message)?.[1];
      bad(char ? `“${quoted}” has “${char}”: use letters only (accents, spaces, hyphens and apostrophes are fine).` : `“${quoted}” is too short: words need at least 3 letters.`);
      continue;
    }
    const first = seen.get(letters);
    if (first !== undefined) {
      bad(`“${quoted}” repeats “${shortQuote(first)}”: remove one.`);
      continue;
    }
    seen.set(letters, word);
    // The book builder reports characters its fonts lack itself.
    const unprintable = printable && characterProblem(`“${quoted}”`, `${word.trim()}${scrambleAnswer(word.trim())}`, largePrint);
    if (BLOCKLIST_STRICT.some((b) => letters.includes(b))) bad(`“${quoted}” can’t be used: it is on the blocklist.`);
    else if (letters.length > MAX_SCRAMBLE_LETTERS) bad(`“${quoted}” has ${letters.length} letters; the most is ${MAX_SCRAMBLE_LETTERS}.`);
    else if (new Set(letters).size === 1) bad(`“${quoted}” can’t be scrambled: its letters are all the same.`);
    else if (unprintable) bad(unprintable);
    else valid.push(word);
  }
  if (errors.length === 0 && valid.length < SCRAMBLE_LIMITS.minWords) {
    errors.push({ word: '', message: `Add at least ${SCRAMBLE_LIMITS.minWords} words: there ${valid.length === 1 ? 'is 1' : `are ${valid.length}`}.` });
  }
  return { errors, valid };
}

/** Why the list is too short for the words asked of each puzzle, or null. */
export function countProblem(listed: number, words: number): string | null {
  if (listed >= words || listed < SCRAMBLE_LIMITS.minWords) return null;
  const short = words - listed;
  return `The list has ${listed} words. Choose ${listed} words in each puzzle or fewer, or add ${short} more ${short === 1 ? 'word' : 'words'}.`;
}

/** How the list is shared out between the puzzles, when it isn't one word each. */
export function shareNote(listed: number, { words, puzzles }: Pick<ScrambleMakerSettings, 'words' | 'puzzles'>): string | null {
  const places = words * puzzles;
  if (listed < words || places === listed) return null;
  if (places < listed) return `${puzzles === 1 ? 'This puzzle uses' : 'These puzzles use'} ${places} of the list’s ${listed} words, chosen by the seed.`;
  return `The list has ${listed} words for ${places} places, so words come again in later puzzles. No puzzle has a word twice.`;
}

/** Why the clue hint can't print yet, or null. */
export function cluesProblem(s: ScrambleMakerSettings, words: readonly string[]): string | null {
  if (s.hint !== 'clue') return null;
  if (s.theme !== null) return 'Clues are for your own words: the ready theme lists have none. Choose “Your own words” under Theme, or another hint.';
  if (words.length === 0) return null;
  const { errors, missing } = checkClues(words, s.clues.split(/\r?\n/), s.largePrint);
  if (errors.length > 0) return errors.join(' ');
  return missing.length > 0 ? missingClues(missing) : null;
}

/** The clues to print, with the clue hint. */
export const makerClues = (s: ScrambleMakerSettings, words: readonly string[]): ClueMap | undefined =>
  s.hint === 'clue' && s.theme === null ? checkClues(words, s.clues.split(/\r?\n/), s.largePrint).map : undefined;

/** Why these words and settings don't fit the page, from the PDF's own fit check, or null. */
function misfit(s: ScrambleMakerSettings, words: readonly string[]): string | null {
  const { pageSize, largePrint, credit, perPage, puzzles } = s;
  const { box } = printableLayout(pageSize, { page: 1, credit: credit ?? creditDefault(pageSize), largePrint });
  const title = printedTitle(s.title, largePrint);
  const pool = scramblePool(words, s.hint, makerClues(s, words));
  // The first and the last page: the shortest and the longest heading.
  for (const first of new Set([0, Math.floor((puzzles - 1) / perPage) * perPage])) {
    const fit = fitScramblePage(box, pool, { mode: 'puzzle', largePrint, ...(title && { title }), perPage, total: puzzles, first, count: Math.min(s.words, words.length), answerLines: s.answerLines });
    if (!fit.ok) return fit.error;
  }
  return null;
}

export const fits = (s: ScrambleMakerSettings, words: readonly string[]): boolean => misfit(s, words) === null;

/** The puzzles-per-page counts the page holds with everything else as it is. */
export const perPageAllowed = (s: ScrambleMakerSettings, words: readonly string[]): SheetCount[] => PER_PAGE_COUNTS.filter((perPage) => fits({ ...s, perPage }, words));

/** The most words in each puzzle, under `below`, that fit; null when not even the fewest do. */
function mostWords(s: ScrambleMakerSettings, words: readonly string[], below: number): number | null {
  if (!fits({ ...s, words: SCRAMBLE_LIMITS.minWords }, words)) return null;
  for (let n = Math.min(below - 1, words.length); n >= SCRAMBLE_LIMITS.minWords; n--) {
    if (fits({ ...s, words: n }, words)) return n;
  }
  return null;
}

const listOf = (parts: readonly string[], join: 'and' | 'or') =>
  parts.length > 1 ? `${parts.slice(0, -1).join(', ')}${join === 'or' ? ',' : ''} ${join} ${parts.at(-1)}` : parts[0]!;

/** The settings besides words and puzzles per page that can make room, as they are named. */
function roomier(s: ScrambleMakerSettings): { name: string; patch: Partial<ScrambleMakerSettings> }[] {
  return [
    ...(s.pageSize !== 'letter' ? [{ name: 'the Letter page size', patch: { pageSize: 'letter' } }] : []),
    ...(s.largePrint ? [{ name: 'large print off', patch: { largePrint: false } }] : []),
    ...(s.hint !== 'none' ? [{ name: 'no hint', patch: { hint: 'none' as const } }] : []),
  ];
}

/** Every choice of some of `items`, the fewest first, the empty one included. */
const choices = <T>(items: readonly T[]): T[][] =>
  items.reduce<T[][]>((all, item) => [...all, ...all.map((chosen) => [...chosen, item])], [[]]).sort((x, y) => x.length - y.length);

/**
 * Several changes at once: settings, then fewer words, then one puzzle a page (in that order,
 * so each can be chosen when it is reached). Null when none of them make the puzzles fit.
 */
function together(s: ScrambleMakerSettings, words: readonly string[]): string | null {
  for (const chosen of choices(roomier(s))) {
    const base: ScrambleMakerSettings = Object.assign({ ...s, perPage: 1 as const }, ...chosen.map((c) => c.patch));
    const n = mostWords(base, words, s.words + 1);
    if (n === null) continue;
    const parts = [...chosen.map((c) => c.name), ...(n < s.words ? [`${n} words in each puzzle`] : [])];
    const per = s.perPage > 1 ? '1 puzzle per page' : '';
    if (parts.length === 0) return `Choose ${per}.`;
    return `Choose ${listOf(parts, 'and')}${per && `, then ${per}`}.`;
  }
  return null;
}

/** The fewest of the longest words whose removal makes the puzzles fit, named; or null. */
function without(s: ScrambleMakerSettings, words: readonly string[]): string | null {
  const length = (word: string) => normalizeWord(word).word.length;
  const longest = [...words].sort((x, y) => length(y) - length(x));
  // No further than a handful: past that the advice is no use, and each try is a fit check.
  for (let k = 1; k <= 5 && words.length - k >= SCRAMBLE_LIMITS.minWords; k++) {
    const gone = new Set(longest.slice(0, k));
    const rest = words.filter((w) => !gone.has(w));
    for (const perPage of new Set([s.perPage, 1 as const])) {
      const n = mostWords({ ...s, perPage }, rest, s.words + 1);
      if (n === null) continue;
      const named = k > 2 ? `the ${k} longest words` : listOf(longest.slice(0, k).map((w) => `“${shortQuote(w)}”`), 'and');
      const parts = [...(n < s.words ? [`${n} words in each puzzle`] : []), ...(perPage < s.perPage ? ['1 puzzle per page'] : [])];
      return `remove ${named}${parts.length ? ` and choose ${listOf(parts, 'and')}` : ''}.`;
    }
  }
  return null;
}

/**
 * Why the puzzles don't fit the page, naming only changes that were checked and do fit;
 * null when they fit. Nothing is changed for the visitor.
 */
export function fitProblem(s: ScrambleMakerSettings, words: readonly string[]): string | null {
  if (words.length < SCRAMBLE_LIMITS.minWords || fits(s, words)) return null;
  const lead = 'These puzzles don’t fit the page.';
  if (s.title && fits({ ...s, title: '' }, words)) return `This title is too long for this page. Shorten it.`;

  const ways: string[] = [];
  const perPage = [...perPageAllowed(s, words)].filter((n) => n < s.perPage).at(-1);
  if (perPage) ways.push(`${perPage} ${perPage === 1 ? 'puzzle' : 'puzzles'} per page`);
  const most = mostWords(s, words, s.words);
  if (most) ways.push(`${most} words in each puzzle`);
  for (const { name, patch } of roomier(s)) if (fits({ ...s, ...patch }, words)) ways.push(name);
  if (ways.length > 0) return `${lead} Choose ${listOf(ways, 'or')}.`;

  const several = together(s, words);
  const removal = without(s, words);
  if (several) return `${lead} ${several}${removal ? ` Or ${removal}` : ''}`;
  return removal ? `${lead} ${removal[0]!.toUpperCase()}${removal.slice(1)}` : lead;
}

/** A problem with the title's characters or length on this page, or null. */
export function titleProblem(s: ScrambleMakerSettings): string | null {
  if (!s.title) return null;
  const characters = characterProblem('The title', s.title, s.largePrint);
  if (characters) return characters;
  // Three short words on a page of their own: all that is left to fail is the heading.
  const small = { ...s, words: 3, perPage: 1 as const, hint: 'none' as const, theme: null, clues: '' };
  const short = ['cat', 'dog', 'owl'];
  return !fits(small, short) && fits({ ...small, title: '' }, short) ? 'This title is too long for this page. Shorten it.' : null;
}

/** The worker job: one item a puzzle, all dealing from one shuffle of the list by the seed. */
export const scrambleJobItems = (s: Pick<ScrambleMakerSettings, 'words' | 'puzzles' | 'seed'>, list: readonly string[]): Extract<JobItem<'scramble'>, { kind: 'scramble' }>[] =>
  Array.from({ length: s.puzzles }, (_, index) => ({
    kind: 'scramble' as const,
    label: `p${index + 1}`,
    options: { words: [...list], count: s.words, deck: { seed: s.seed, index } },
  }));

/** "animals-word-scramble.pdf" from the title; "word-scramble.pdf" without one. */
export function pdfFileName(title: string): string {
  const slug = slugify(title).replace(/-?word-scramble$/, '');
  return slug ? `${slug}-word-scramble.pdf` : 'word-scramble.pdf';
}

/** One line for screen readers: the letters of the puzzles shown, with the words on an answer page. */
export function scrambleSummary(results: readonly ScrambleResult[], { first = 0, total = results.length, answers = false, clues }: { first?: number; total?: number; answers?: boolean; clues?: ClueMap | undefined } = {}): string {
  const puzzles = results.map((result, i) => {
    const list = result.entries.map((e, k) => {
      const clue = clues?.[e.word];
      return `${k + 1}. ${[...e.scrambled].join(' ')}${clue ? ` (${clue.replace(/[.;]+$/, '')})` : ''}${answers ? `: ${e.display}` : ''}`;
    });
    return `${total > 1 ? `Puzzle ${first + i + 1}: ` : ''}${list.join('; ')}.`;
  });
  return `Word scramble. ${puzzles.join(' ')}`;
}
