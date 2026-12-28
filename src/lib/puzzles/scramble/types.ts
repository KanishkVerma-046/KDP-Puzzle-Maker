import type { Seed } from '../rng';

export interface ScrambleOptions {
  /**
   * The whole word list, as typed (phrases and accents welcome). No scramble spells any of
   * these words, whether or not this puzzle uses it.
   */
  words: readonly string[];
  /** How many of the words go in this puzzle; all of them by default. */
  count?: number;
  /**
   * Puzzles sharing one deck deal the list between them: puzzle `index` (from 0) takes the
   * next `count` words of a shuffle of the list by `seed`, so every word is used before any
   * is used again, and none twice in one puzzle. Without it the seed picks the words.
   */
  deck?: { seed: Seed; index: number };
  blocklistVersion?: number;
  seed: number;
}

export interface ScrambleEntry {
  /** The word as typed, for the answer. */
  display: string;
  /** Its letters, A to Z in capitals. */
  word: string;
  /** The same letters in another order. */
  scrambled: string;
}

export interface ScrambleSettings {
  words: string[];
  count: number;
  deck?: { seed: Seed; index: number };
  blocklistVersion: number;
}

export interface ScrambleResult {
  entries: ScrambleEntry[];
  seed: number;
  settings: ScrambleSettings;
  outputVersion: number;
}
