import type { Seed } from '../rng';

export interface CrosswordOptions {
  /** Distinct words or phrases of 3 to 17 letters A to Z (accents and spacing are removed). */
  words: string[];
  /** Words in the puzzle, dealt from the list; absent is the whole list. At most 30. */
  count?: number;
  /** Puzzle `index` of a set sharing one list, dealt by the deck's own seed. */
  deck?: { seed: Seed; index: number };
  seed: number;
}

export type CrosswordDirection = 'across' | 'down';

export interface CrosswordWord {
  /** The letters in the grid. */
  word: string;
  /** The word as typed. */
  display: string;
}

export interface CrosswordEntry extends CrosswordWord {
  row: number;
  col: number;
  direction: CrosswordDirection;
  number: number;
}

export interface CrosswordResult {
  /** The grid, cut to the letters: '.' for no square. */
  rows: string[];
  /** By number, across before down. */
  entries: CrosswordEntry[];
  /** Words that could not be crossed into the grid: never dropped quietly. */
  unplaced: CrosswordWord[];
  seed: number;
  outputVersion: number;
}
