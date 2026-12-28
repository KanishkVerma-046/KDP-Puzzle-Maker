import type { FillinSize } from './limits';

export interface FillinOptions {
  /** Grid side: 9, 11, 13 (the default), 15 or 17. */
  size?: number;
  seed: number;
}

export type FillinDirection = 'across' | 'down';

/** A space in the grid: where it starts, which way it runs and how many cells it has. */
export interface FillinSpace {
  row: number;
  col: number;
  direction: FillinDirection;
  length: number;
}

export interface FillinEntry extends FillinSpace {
  /** The number that goes here, as its digits. */
  number: string;
}

export interface FillinResult {
  /** `size` strings of `size` characters: a digit for each open cell, '.' for the rest. */
  rows: string[];
  entries: FillinEntry[];
  seed: number;
  settings: { size: FillinSize };
  outputVersion: number;
}
