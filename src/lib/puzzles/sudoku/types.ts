import type { Seed } from '../rng';

export type SudokuDifficulty = 'easy' | 'medium' | 'hard' | 'expert';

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
  /** Default 'rotational'. */
  symmetry?: SudokuSymmetry;
  /** Generation attempts before giving up, each from `fork('attempt-N')`. Default 5000. */
  maxAttempts?: number;
}

/** Everything needed to regenerate a puzzle: `generateSudoku({ ...settings, seed })`. */
export interface SudokuSettings {
  difficulty: SudokuDifficulty;
  symmetry: SudokuSymmetry;
  maxAttempts: number;
}

export interface SudokuResult {
  /** 81 cells, row-major, 0 = empty. */
  puzzle: number[];
  /** 81 cells, row-major, all filled. */
  solution: number[];
  rating: SudokuRating;
  seed: Seed;
  settings: SudokuSettings;
  /** `SUDOKU_OUTPUT_VERSION` of the engine that made it. */
  outputVersion: number;
  /** Which attempt succeeded (1-based); for progress reporting and tuning. */
  attempts: number;
}
