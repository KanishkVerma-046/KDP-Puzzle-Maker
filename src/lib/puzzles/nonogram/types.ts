import type { NonogramSize, NonogramSource } from './limits';

export interface NonogramOptions {
  /** Grid side: 10 (the default), 15 or 20. */
  size?: number;
  /** 'pictures' (the default) from the picture set, or a mirrored 'random' pattern. */
  source?: NonogramSource;
  /** With 'pictures': which one; absent, the seed picks. */
  picture?: string;
  /** With 'pictures', for a set: its seed and this puzzle's place, so no picture comes twice. */
  deck?: { seed: number; place: number };
  seed: number;
}

export interface NonogramResult {
  /** `size` strings of `size` characters: '#' shaded, '.' blank. */
  rows: string[];
  rowClues: number[][];
  colClues: number[][];
  /** The picture's id and name; null for a random pattern. */
  picture: string | null;
  name: string | null;
  seed: number;
  settings: { size: NonogramSize; source: NonogramSource };
  outputVersion: number;
}
