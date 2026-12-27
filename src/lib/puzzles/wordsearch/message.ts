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
  const display = input.normalize('NFC').replace(/\s+/g, ' ').trim();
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
      if (cells.length < length && !used.has(`${r},${c}`)) cells.push({ row: r, col: c });
    }),
  );
  return cells;
}

/** Whether cells are consecutive letters of the message, read forwards: such a reading is the seller's own text. */
export function withinMessage(indices: readonly (number | undefined)[]): boolean {
  const first = indices[0];
  return first !== undefined && indices.every((v, k) => v === first + k);
}
