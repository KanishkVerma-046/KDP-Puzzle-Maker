import { CLUE_MAX, missingClues, type ClueMap } from '@lib/clues';
import { characterProblem, printedTitle, shortQuote } from '@lib/printable-text';
import { creditDefault, fitCrosswordSet, printableLayout, type PrintablePageSize } from '@lib/pdf/fit';
import type { CrosswordResult } from '@lib/puzzles';
// Leaf modules, not the @lib/puzzles barrel: the engine stays out of the page bundle.
import { CROSSWORD_LIMITS, MAX_CROSSWORD_LETTERS } from '@lib/puzzles/crossword/limits';
import { BLOCKLIST_STRICT } from '@lib/puzzles/wordsearch/blocklist';
import { normalizeWord } from '@lib/puzzles/wordsearch/normalize';
import type { JobItem } from '@lib/workers';
import { isPageSize, onOff, parseSeed, slugify } from './generator';
import { SAMPLE_TITLE } from './crossword-sample';

export { pageSizeLabel, pageSizeOptions, parseSeed, type PageSizeOption } from './generator';
export { CROSSWORD_LIMITS };

/*
 * The crossword maker (/crossword-maker) as pure functions: the typed "word, clue" lines,
 * settings and their URL form, the fit check and what would make a refused page fit, the
 * worker job, and the words the page shows. The island state lives in
 * src/components/tools/crossword/state.ts.
 */

export const CROSSWORD_PER_PAGE = [1, 2, 4] as const;
export type CrosswordPerPage = (typeof CROSSWORD_PER_PAGE)[number];

export interface CrosswordSettings {
  /** Typed text: never in the URL. */
  title: string;
  /** Words in each puzzle. A shorter list is used whole. */
  words: number;
  puzzles: number;
  perPage: CrosswordPerPage;
  answerPage: boolean;
  largePrint: boolean;
  pageSize: PrintablePageSize;
  /** The credit line; null follows the page size. */
  credit: boolean | null;
  seed: number;
}

export const TITLE_MAX = 60;
export const MAX_PUZZLES = 50;

export const CROSSWORD_DEFAULTS: CrosswordSettings = {
  title: SAMPLE_TITLE,
  words: 12,
  puzzles: 1,
  perPage: 1,
  answerPage: true,
  largePrint: false,
  pageSize: 'letter',
  credit: null,
  seed: 2026,
};

const whole = (text: string | null, min: number, max: number): number | null => {
  if (text === null || !/^\d{1,4}$/.test(text)) return null;
  const n = Number(text);
  return n >= min && n <= max ? n : null;
};

/** Reads settings from a query string; unknown or invalid values fall back one by one. */
export function parseCrosswordSearch(search: string): CrosswordSettings {
  const params = new URLSearchParams(search);
  const d = CROSSWORD_DEFAULTS;
  const page = params.get('page') ?? '';
  const per = Number(params.get('per'));
  return {
    title: d.title,
    words: whole(params.get('words'), CROSSWORD_LIMITS.minWords, CROSSWORD_LIMITS.maxWords) ?? d.words,
    puzzles: whole(params.get('puzzles'), 1, MAX_PUZZLES) ?? d.puzzles,
    perPage: CROSSWORD_PER_PAGE.find((n) => n === per) ?? d.perPage,
    answerPage: onOff(params.get('answers')) ?? d.answerPage,
    largePrint: onOff(params.get('lp')) ?? d.largePrint,
    pageSize: isPageSize(page) ? page : d.pageSize,
    credit: onOff(params.get('credit')),
    seed: parseSeed(params.get('seed') ?? '') ?? d.seed,
  };
}

/** The query string for the settings: what differs from the defaults, seed always; never typed text. */
export function crosswordSearch(s: CrosswordSettings): string {
  const d = CROSSWORD_DEFAULTS;
  const params = new URLSearchParams();
  if (s.words !== d.words) params.set('words', String(s.words));
  if (s.puzzles !== d.puzzles) params.set('puzzles', String(s.puzzles));
  if (s.perPage !== d.perPage) params.set('per', String(s.perPage));
  if (!s.answerPage) params.set('answers', 'off');
  if (s.largePrint) params.set('lp', 'on');
  if (s.pageSize !== d.pageSize) params.set('page', s.pageSize);
  if (s.credit !== null) params.set('credit', s.credit ? 'on' : 'off');
  params.set('seed', String(s.seed));
  return `?${params}`;
}

/* The typed list. */

export interface CrosswordLine {
  /** The line's number in the box, from 1. */
  line: number;
  word: string;
  clue: string;
}

/** A CSV field: without its quotes (and the empty columns after it) when it has them. */
function unquote(field: string): string {
  const quoted = /^\s*"((?:[^"]|"")*)"[\s,]*$/.exec(field);
  return (quoted ? quoted[1]!.replaceAll('""', '"') : field.replace(/,+\s*$/, '')).replace(/\s+/g, ' ').trim().normalize('NFC');
}

/** The most lines one quoted clue runs over. */
const QUOTED_LINES = 6;

/** The text's lines, a quoted field with line breaks in it (a spreadsheet cell) joined, each with its number. */
function rowsOf(text: string): [string, number][] {
  const lines = text.split(/\r?\n/);
  const open = (row: string) => /(^|[,:\t])[ ]*"/.test(row) && row.split('"').length % 2 === 0;
  const rows: [string, number][] = [];
  for (let i = 0; i < lines.length; i++) {
    let row = lines[i]!;
    let end = i;
    while (open(row) && end - i + 1 < QUOTED_LINES && end + 1 < lines.length) row += ` ${lines[++end]!}`;
    // A quote that never closes is ordinary text.
    if (end > i && open(row)) rows.push([lines[i]!, i + 1]);
    else {
      rows.push([row, i + 1]);
      i = end;
    }
  }
  return rows;
}

/**
 * One "word, clue" a line (a colon or a tab also separates, so CSV and spreadsheet cells
 * paste as they are). A first line reading "word, clue" is a column heading.
 */
export function parseEntries(text: string): CrosswordLine[] {
  const lines = rowsOf(text).flatMap(([raw, line]): CrosswordLine[] => {
    if (!raw.replace(/[\s,]/g, '')) return [];
    const at = raw.search(/[,:\t]/);
    return [{ line, word: unquote(at < 0 ? raw : raw.slice(0, at)), clue: at < 0 ? '' : unquote(raw.slice(at + 1)) }];
  });
  const head = lines[0];
  return head && /^words?$/i.test(head.word) && /^clues?$/i.test(head.clue) ? lines.slice(1) : lines;
}

export interface CrosswordList {
  errors: string[];
  /** The usable words, as typed, in list order. */
  words: string[];
  /** By grid form. */
  clues: ClueMap;
}

/** Errors named at once; more would bury the box. */
const NAMED_ERRORS = 12;

/** Every problem in the typed list, and the words and clues that are fine. */
export function checkEntries(lines: readonly CrosswordLine[], largePrint: boolean): CrosswordList {
  const errors: string[] = [];
  const words: string[] = [];
  const clues: Record<string, string> = {};
  const missing: string[] = [];
  const seen = new Map<string, string>();
  if (lines.length === 0) return { errors: ['Add at least 3 lines, each as word, clue.'], words, clues };
  if (lines.length > CROSSWORD_LIMITS.maxList) return { errors: [`The list has ${lines.length} lines; the most is ${CROSSWORD_LIMITS.maxList}.`], words, clues };
  for (const { line, word, clue } of lines) {
    const quoted = shortQuote(word);
    let letters: string;
    try {
      letters = normalizeWord(word).word;
    } catch (error) {
      const char = /contains "(.+?)"/.exec((error as Error).message)?.[1];
      errors.push(
        !word
          ? `Line ${line} has a clue but no word.`
          : char
            ? `“${quoted}” has “${char}”: use letters only (accents, spaces, hyphens and apostrophes are fine).`
            : `“${quoted}” is too short: words need at least 3 letters.`,
      );
      continue;
    }
    const first = seen.get(letters);
    if (first !== undefined) {
      errors.push(`“${quoted}” repeats “${shortQuote(first)}”: remove one.`);
      continue;
    }
    seen.set(letters, word);
    const bad = characterProblem(`“${quoted}”`, word, largePrint) || (clue && characterProblem(`The clue for “${quoted}”`, clue, largePrint));
    if (BLOCKLIST_STRICT.some((b) => letters.includes(b))) errors.push(`“${quoted}” can’t be used: it is on the blocklist.`);
    else if (letters.length > MAX_CROSSWORD_LETTERS) errors.push(`“${quoted}” has ${letters.length} letters; the most is ${MAX_CROSSWORD_LETTERS}.`);
    else if (bad) errors.push(bad);
    else if (clue.length > CLUE_MAX) errors.push(`The clue for “${quoted}” is ${clue.length} characters; the most is ${CLUE_MAX}.`);
    else {
      words.push(word);
      if (clue) clues[letters] = clue;
      else missing.push(word);
    }
  }
  if (missing.length > 0) errors.push(missingClues(missing));
  if (errors.length === 0 && words.length < CROSSWORD_LIMITS.minWords) {
    errors.push(`Add at least ${CROSSWORD_LIMITS.minWords} words: there ${words.length === 1 ? 'is 1' : `are ${words.length}`}.`);
  }
  if (errors.length > NAMED_ERRORS) errors.splice(NAMED_ERRORS, errors.length, `And ${errors.length - NAMED_ERRORS} more problems.`);
  return { errors, words, clues };
}

/** How the list is shared out between the puzzles, when it isn't one word each. */
export function shareNote(listed: number, { words, puzzles }: Pick<CrosswordSettings, 'words' | 'puzzles'>): string | null {
  const each = Math.min(words, listed);
  const places = each * puzzles;
  if (listed < words) return `The list has ${listed} words, so ${puzzles === 1 ? 'the puzzle uses' : 'each puzzle uses'} all of them.`;
  if (places === listed) return null;
  if (places < listed) return `${puzzles === 1 ? 'This puzzle uses' : 'These puzzles use'} ${places} of the list’s ${listed} words, chosen by the seed.`;
  return `The list has ${listed} words for ${places} places, so words come again in later puzzles. No puzzle has a word twice.`;
}

/** The worker job: one item a puzzle, all dealing from one shuffle of the list by the seed. */
export const crosswordJobItems = (s: Pick<CrosswordSettings, 'words' | 'puzzles' | 'seed'>, list: readonly string[]): Extract<JobItem<'crossword'>, { kind: 'crossword' }>[] =>
  Array.from({ length: s.puzzles }, (_, index) => ({
    kind: 'crossword' as const,
    label: `p${index + 1}`,
    options: { words: [...list], count: Math.min(s.words, list.length), deck: { seed: s.seed, index } },
  }));

/** The words no grid had room for, puzzle by puzzle. */
export const unplacedWords = (results: readonly CrosswordResult[]): { puzzle: number; words: string[] }[] =>
  results.flatMap((r, i) => (r.unplaced.length ? [{ puzzle: i + 1, words: r.unplaced.map((u) => u.display) }] : []));

/** The puzzles (from 1) with fewer words in their grid than a puzzle may have. */
export const thinPuzzles = (results: readonly CrosswordResult[]): number[] => results.flatMap((r, i) => (r.entries.length < CROSSWORD_LIMITS.minWords ? [i + 1] : []));

/* The fit check: the PDF's own layout, on the finished puzzles. */

/** Why these puzzles don't fit the page with these settings, or null. */
function misfit(s: CrosswordSettings, results: readonly CrosswordResult[], clues: ClueMap): string | null {
  const { pageSize, largePrint, credit, perPage } = s;
  const { box } = printableLayout(pageSize, { page: 1, credit: credit ?? creditDefault(pageSize), largePrint });
  const title = printedTitle(s.title, largePrint);
  const fit = fitCrosswordSet(box, { results, clues, largePrint, ...(title && { title }), perPage });
  return fit.ok ? null : fit.error;
}

export const fits = (s: CrosswordSettings, results: readonly CrosswordResult[], clues: ClueMap): boolean => misfit(s, results, clues) === null;

export const listOf = (parts: readonly string[], join: 'and' | 'or') =>
  parts.length > 1 ? `${parts.slice(0, -1).join(', ')}${join === 'or' ? ',' : ''} ${join} ${parts.at(-1)}` : parts[0]!;

/** Changes of page settings, each as it is named. None of them changes the puzzles. */
function roomier(s: CrosswordSettings): { name: string; patch: Partial<CrosswordSettings> }[] {
  return [
    ...(s.perPage > 1 ? [{ name: '1 puzzle per page', patch: { perPage: 1 as const } }] : []),
    ...(s.pageSize !== 'letter' ? [{ name: 'the Letter page size', patch: { pageSize: 'letter' } }] : []),
    ...(s.largePrint ? [{ name: 'large print off', patch: { largePrint: false } }] : []),
  ];
}

export const FIT_LEAD = 'These puzzles don’t fit the page.';

/**
 * Why the puzzles don't fit, naming only page settings that were checked and do fit; null
 * when they fit. `fewer` is a smaller word count whose puzzles were made and checked.
 */
export function fitProblem(s: CrosswordSettings, results: readonly CrosswordResult[], clues: ClueMap, fewer: number | null = null): string | null {
  if (results.length === 0 || fits(s, results, clues)) return null;
  if (s.title && fits({ ...s, title: '' }, results, clues)) return 'This title is too long for this page. Shorten it.';
  const changes = roomier(s);
  const ways = changes.filter(({ patch }) => fits({ ...s, ...patch }, results, clues)).map((c) => c.name);
  if (ways.length === 0) {
    // No single change does: the fewest together.
    const sets = changes.reduce<(typeof changes)[]>((all, c) => [...all, ...all.map((chosen) => [...chosen, c])], [[]]).sort((a, b) => a.length - b.length);
    const together = sets.find((chosen) => chosen.length > 1 && fits(Object.assign({ ...s }, ...chosen.map((c) => c.patch)), results, clues));
    if (together) ways.push(listOf(together.map((c) => c.name), 'and'));
  }
  if (fewer !== null) ways.push(`${fewer} words in each puzzle`);
  return ways.length ? `${FIT_LEAD} Choose ${listOf(ways, 'or')}.` : FIT_LEAD;
}

/** "animals-crossword.pdf" from the title; "crossword.pdf" without one. */
export function pdfFileName(title: string): string {
  const slug = slugify(title).replace(/-?crossword$/, '');
  return slug ? `${slug}-crossword.pdf` : 'crossword.pdf';
}

/** One line for screen readers: the grid's size and the clues, with the words on an answer page. */
export function crosswordSummary(results: readonly CrosswordResult[], clues: ClueMap, { first = 0, total = results.length, answers = false }: { first?: number; total?: number; answers?: boolean } = {}): string {
  const puzzles = results.map((result, i) => {
    const list = (direction: 'across' | 'down') =>
      result.entries
        .filter((e) => e.direction === direction)
        .map((e) => `${e.number}. ${(clues[e.word] ?? '').replace(/[.;]+$/, '')} (${e.word.length})${answers ? `: ${e.display}` : ''}`)
        .join('; ');
    return `${total > 1 ? `Puzzle ${first + i + 1}: ` : ''}${result.rows[0]!.length} by ${result.rows.length} grid. Across: ${list('across')}. Down: ${list('down')}.`;
  });
  return `Crossword. ${puzzles.join(' ')}`;
}
