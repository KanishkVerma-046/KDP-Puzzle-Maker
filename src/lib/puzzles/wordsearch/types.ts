import type { Seed } from '../rng';
import type { Blocklist } from './blocklist';
import type { Direction } from './directions';
import type { ShapeId } from './shapes';

export interface Cell {
  row: number;
  col: number;
}

/** How empty cells are filled once the words are placed. */
export type FillerMode = 'frequency' | 'wordLetters';

export interface WordSearchOptions {
  /** Display forms, e.g. "Ice Cream". The grid uses the normalized form (ICECREAM). */
  words: readonly string[];
  /**
   * Use this many of `words`, a pool, chosen by the seed (from `fork('words')`, so the
   * grid is the one the chosen words alone would give) and kept in pool order. The whole
   * pool is checked. `settings.words` records the chosen words. Default: every word.
   */
  wordCount?: number;
  /**
   * For a list that may hold more than the grid can (a theme list): when the words can't all
   * be placed (or one is longer than the grid), use this many of those that fit the grid,
   * chosen by the seed as `wordCount` chooses them, trying each count in turn. A list that
   * can be placed is unaffected. `settings.words` records the words used.
   */
  fallbackWordCounts?: readonly number[];
  /** Square grid size, 8–25 (the makers offer 10–25). Use `rows` and `cols` instead for a non-square grid. */
  size?: number;
  rows?: number;
  cols?: number;
  /** Directions words may read in. Order does not matter. */
  directions: readonly Direction[];
  seed: Seed;
  /** Words may cross and share a matching letter. Default true. */
  allowOverlap?: boolean;
  /**
   * 'frequency' (default): English letter frequencies. 'wordLetters': biased toward
   * the letters of the word list, which leaves more near-misses and a harder puzzle.
   */
  filler?: FillerMode;
  /** Fit checks per placement round before retrying from a forked RNG. Default 50 000. */
  maxAttempts?: number;
  /**
   * A custom blocklist instead of the built-in one; a missing tier is empty. Default:
   * the built-in lists of `blocklistVersion`.
   */
  blocklist?: Partial<Blocklist>;
  /** Built-in blocklist version (`BLOCKLISTS`). Default: the latest. */
  blocklistVersion?: number;
  /** English letter frequency version (`LETTER_FREQUENCIES`). Default: the latest. */
  letterFrequencyVersion?: number;
  /**
   * A hidden message: the unused cells spell its letters in reading order, and any cells
   * after it take filler. Spaces and punctuation take no cell. None when empty.
   */
  message?: string;
  /**
   * Letters only inside this shape, on a square grid of at least `SHAPE_MIN_SIZE`; the
   * other cells of `grid` are ''. Default: the whole square.
   */
  shape?: ShapeId;
}

/** Everything needed to regenerate a puzzle: `generateWordSearch({ ...settings, seed })`. */
export interface WordSearchSettings {
  words: string[];
  rows: number;
  cols: number;
  directions: Direction[];
  allowOverlap: boolean;
  filler: FillerMode;
  maxAttempts: number;
  blocklistVersion: number;
  letterFrequencyVersion: number;
  /** Only present when a custom blocklist was given (normalized to uppercase). */
  blocklist?: { strict: string[]; gridOnly: string[] };
  /** Only present with a hidden message (as typed, spaces tidied). */
  message?: string;
  /** Only present with a shaped grid. */
  shape?: ShapeId;
}

export interface Placement {
  /** Normalized grid form, e.g. ICECREAM. */
  word: string;
  /** As given, trimmed, e.g. "Ice Cream". */
  display: string;
  start: Cell;
  direction: Direction;
  /** One cell per letter, from start in reading order. */
  cells: Cell[];
}

export interface WordSearchResult {
  /** `rows` arrays of `cols` uppercase letters A–Z; '' for a cell outside `settings.shape`. */
  grid: string[][];
  /** One per word, in the order the words were given. */
  placements: Placement[];
  /** Non-fatal issues with the word list (folded accents, contained words, palindromes). */
  warnings: string[];
  seed: Seed;
  settings: WordSearchSettings;
  /** `WORD_SEARCH_OUTPUT_VERSION` of the engine that made it. */
  outputVersion: number;
}
