import { foldAccents } from './normalize';
import type { Cell, WordSearchResult } from './types';

/*
 * The hidden message: once the words are placed, the unused cells spell it in reading order
 * (left to right, top to bottom); any cells after it take ordinary filler. Leaf module: page
 * code reads it without the engine.
 */

/** Characters that stay in the blank line but take no cell. */
const PUNCTUATION = /^[.,!?;:'"‘’“”ʼ()\-‐‑–—…]$/;
const DASHES = /[-‐‑–—…]+/;

export interface NormalizedMessage {
  /** As typed, trimmed, runs of spaces made one. */
  display: string;
  /** What the leftover cells spell: A–Z only. */
  letters: string;
  /** One entry per typed word: an underscore per letter, punctuation as typed ("___’_"). */
  blanks: string[];
  /** The letters of each word (split at spaces and dashes), for the blocklist. */
  words: string[];
}

/** Throws, saying what's wrong, on anything that can't go in the grid (digits, symbols, other scripts). */
export function normalizeMessage(input: string): NormalizedMessage {
  // The hyphens and apostrophe the fonts have no glyph for are written as the ones they do.
  const display = input.normalize('NFC').replace(/[\u2010\u2011]/g, '-').replace(/\u02bc/g, '\u2019').replace(/\s+/g, ' ').trim();
  if (display === '') throw new Error('The hidden message is empty.');
  const blanks: string[] = [];
  const words: string[] = [];
  let letters = '';
  for (const token of display.split(' ')) {
    let blank = '';
    let word = '';
    const end = () => {
      if (word) words.push(word);
      word = '';
    };
    for (const ch of token) {
      if (PUNCTUATION.test(ch)) {
        blank += ch;
        if (DASHES.test(ch)) end();
        continue;
      }
      const folded = foldAccents(ch);
      if (!/^[A-Za-z]+$/.test(folded)) {
        throw new Error(`The hidden message has "${ch}". Use letters, spaces and punctuation; digits and symbols can’t go in the grid.`);
      }
      blank += '_'.repeat(folded.length);
      word += folded.toUpperCase();
      letters += folded.toUpperCase();
    }
    end();
    blanks.push(blank);
  }
  if (letters === '') throw new Error('The hidden message has no letters.');
  return { display, letters, blanks, words };
}

/** The cells that spell the message: the first unused ones in reading order. Empty without a message. */
export function messageCells({ grid, placements, settings }: Pick<WordSearchResult, 'grid' | 'placements' | 'settings'>): Cell[] {
  if (!settings.message) return [];
  const length = normalizeMessage(settings.message).letters.length;
  const used = new Set(placements.flatMap((p) => p.cells.map((c) => `${c.row},${c.col}`)));
  const cells: Cell[] = [];
  grid.forEach((row, r) =>
    row.forEach((_, c) => {
      // '' is a cell outside a shaped grid.
      if (cells.length < length && grid[r]![c] !== '' && !used.has(`${r},${c}`)) cells.push({ row: r, col: c });
    }),
  );
  return cells;
}

/**
 * Whether cells are consecutive letters of the message, read forwards or backwards: such a
 * reading is the seller's own text. Blocked words in it are refused before any grid is made.
 */
export function withinMessage(indices: readonly (number | undefined)[]): boolean {
  const first = indices[0];
  if (first === undefined) return false;
  const step = (indices[1] ?? first + 1) - first;
  return Math.abs(step) === 1 && indices.every((v, k) => v === first + k * step);
}

const reversed = (word: string) => [...word].reverse().join('');

/** How a listed word (grid form) reads along the message's letters, if it does. */
export function clashInMessage(letters: string, word: string): 'forwards' | 'backwards' | null {
  if (letters.includes(word)) return 'forwards';
  return letters.includes(reversed(word)) ? 'backwards' : null;
}

/**
 * Why the message can't be printed for the blocklist, or null. The grid holds its letters with
 * no spaces and is read in every direction, so a blocked word counts wherever the letters make
 * it. As with a listed word, one held inside a single typed word is fine (ASS in CLASS),
 * unless it is a strict one read forwards.
 */
export function blockedMessageProblem(
  { letters, words }: Pick<NormalizedMessage, 'letters' | 'words'>,
  { strict, gridOnly }: { strict: readonly string[]; gridOnly: readonly string[] },
): string | null {
  const wordAt = words.flatMap((word, i) => Array<number>(word.length).fill(i));
  for (const blocked of [...strict, ...gridOnly]) {
    for (const reading of [blocked, reversed(blocked)]) {
      for (let at = letters.indexOf(reading); at !== -1; at = letters.indexOf(reading, at + 1)) {
        const from = wordAt[at]!;
        const to = wordAt[at + reading.length - 1]!;
        const isStrict = strict.includes(blocked);
        if (from === to && !(reading === blocked && isStrict)) continue;
        // The letters as they stand in the message; a strict word's middle is not printed back.
        const found = isStrict ? `${reading[0]}${'*'.repeat(reading.length - 2)}${reading.at(-1)}` : reading;
        const spanned = words.slice(from, to + 1);
        // Words that are nothing but the strict word (spaced out, say) are counted, not quoted.
        const where =
          isStrict && spanned.join('') === reading
            ? from === to
              ? `in word ${from + 1}`
              : `in words ${from + 1} to ${to + 1}`
            : `in “${spanned.join(' ')}”`;
        const direction = reading === blocked ? 'forwards' : 'backwards';
        return `The hidden message can’t be used: the letters “${found}” ${where} spell a word on the blocklist when read ${direction} (the grid has no spaces). Change those letters.`;
      }
    }
  }
  return null;
}
