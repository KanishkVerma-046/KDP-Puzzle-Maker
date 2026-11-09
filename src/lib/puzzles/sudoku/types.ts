import type { Seed } from '../rng';

export type SudokuDifficulty = 'easy' | 'medium' | 'hard' | 'expert';

/**
 * Grid side (T20b): 9 (3 × 3 boxes), 6 (2 × 3 boxes, 2 rows by 3 columns) or 4 (2 × 2
 * boxes). The small sizes come in easy and medium, solvable with singles alone.
 */
export type SudokuGridSize = 4 | 6 | 9;
export type SmallSudokuSize = Exclude<SudokuGridSize, 9>;

/**
 * A 4 × 4 puzzle's solution grid from a shuffled deck of all 288: the items of one job (a
 * book section, a printable set, a maker sheet) share the deck seed and take indexes 0, 1,
 * 2…, so up to 288 of them get different grids, each made on its own.
 */
export interface SudokuDeck {
  seed: Seed;
  /** Place in the deck, from 0; index 288 starts the deck over. */
  index: number;
}

/** 'rotational': givens are 180° symmetric, as in printed books. */
export type SudokuSymmetry = 'rotational' | 'none';

/** Logical solving techniques, easiest first (see `TECHNIQUES` for bands and weights). */
export type Technique =
  | 'hiddenSingle'
  | 'nakedSingle'
  | 'pointing'
  | 'boxLineReduction'
  | 'nakedPair'
  | 'hiddenPair'
  | 'nakedTriple'
  | 'hiddenTriple'
  | 'xWing'
  | 'skyscraper'
  | 'twoStringKite'
  | 'swordfish'
  | 'xyWing'
  | 'xyzWing';

export interface SudokuRating {
  /** The band of the hardest technique the solve needed. */
  difficulty: SudokuDifficulty;
  /** Weighted step count, for ordering puzzles within a difficulty (higher = harder). */
  score: number;
  /** Number of givens. */
  clueCount: number;
  /** How many steps of each technique the solve used. */
  techniques: Record<Technique, number>;
}

export interface SudokuOptions {
  difficulty: SudokuDifficulty;
  seed: Seed;
  /** Grid side, default 9. 4 and 6 take 'easy' or 'medium' only. */
  size?: SudokuGridSize;
  /** 4 × 4 only: take the solution grid from this deck place instead of a random fill. */
  deck?: SudokuDeck;
  /** Default 'rotational'. */
  symmetry?: SudokuSymmetry;
  /** Generation attempts before giving up, each from `fork('attempt-N')`. Default 5000. */
  maxAttempts?: number;
}

/** Everything needed to regenerate a puzzle: `generateSudoku({ ...settings, seed })`. */
export interface SudokuSettings {
  /** 4 or 6; left out for 9 × 9, so 9 × 9 results are exactly as before T20b. */
  size?: SmallSudokuSize;
  difficulty: SudokuDifficulty;
  symmetry: SudokuSymmetry;
  maxAttempts: number;
  /** Present when the solution came from a deck. */
  deck?: SudokuDeck;
}

export interface SudokuResult {
  /** size × size cells (81, 36 or 16), row-major, 0 = empty. */
  puzzle: number[];
  /** size × size cells, row-major, all filled. */
  solution: number[];
  rating: SudokuRating;
  seed: Seed;
  settings: SudokuSettings;
  /** `SUDOKU_OUTPUT_VERSION` of the engine that made it. */
  outputVersion: number;
  /** Which attempt succeeded (1-based); for progress reporting and tuning. */
  attempts: number;
}
