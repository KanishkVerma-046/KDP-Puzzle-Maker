import type { SmallSudokuSize, SudokuDifficulty, SudokuGridSize, Technique } from './types';

/*
 * The difficulty bands and the technique table (name, band, score weight), apart from the
 * solving code in techniques.ts, so pages can show them without bundling the engine.
 */

export const DIFFICULTIES: readonly SudokuDifficulty[] = Object.freeze(['easy', 'medium', 'hard', 'expert']);

/** Grid sides, largest first (the maker's order). */
export const SUDOKU_GRID_SIZES: readonly SudokuGridSize[] = Object.freeze([9, 6, 4]);

/** Rows and columns per box, per grid side: 6 × 6 has 2 × 3 boxes, 2 rows by 3 columns. */
export const SUDOKU_BOXES: Readonly<Record<SudokuGridSize, { readonly boxRows: number; readonly boxCols: number }>> = Object.freeze({
  4: Object.freeze({ boxRows: 2, boxCols: 2 }),
  6: Object.freeze({ boxRows: 2, boxCols: 3 }),
  9: Object.freeze({ boxRows: 3, boxCols: 3 }),
});

/** Levels of the small grids: both solvable with naked and hidden singles alone. */
export const SMALL_DIFFICULTIES: readonly SudokuDifficulty[] = Object.freeze(['easy', 'medium']);

/** The levels a grid side comes in: all four for 9 × 9, easy and medium for 6 × 6 and 4 × 4. */
export const sudokuDifficultiesFor = (size: SudokuGridSize): readonly SudokuDifficulty[] => (size === 9 ? DIFFICULTIES : SMALL_DIFFICULTIES);

/** Different full 4 × 4 grids: a 4 × 4 job holds at most this many different solutions. */
export const FOUR_BY_FOUR_GRID_COUNT = 288;

/**
 * The small grids' levels (T20b). Singles always solve them, and on grids this small a
 * single is nearly always open, so the score is close to the number of empty cells plus a
 * little for the last few cells: the clue count sets the level, and the score bounds hold
 * each level to the solves its clue range gives. Easy needs at least `minClues` and at most
 * `maxScore`; anything else that singles solve rates medium. Rotational symmetry removes
 * cells in pairs, so its clue counts are even (no grid of even side has a centre cell).
 */
export const SMALL_SUDOKU_LEVELS: Readonly<
  Record<SmallSudokuSize, { easy: { minClues: number; maxClues: number; maxScore: number }; medium: { minClues: number; maxClues: number; minScore: number } }>
> = Object.freeze({
  4: Object.freeze({ easy: Object.freeze({ minClues: 8, maxClues: 10, maxScore: 11 }), medium: Object.freeze({ minClues: 6, maxClues: 7, minScore: 12 }) }),
  6: Object.freeze({ easy: Object.freeze({ minClues: 18, maxClues: 22, maxScore: 22 }), medium: Object.freeze({ minClues: 12, maxClues: 15, minScore: 24 }) }),
});

export interface TechniqueBand {
  name: Technique;
  band: SudokuDifficulty;
  /** Score per step. */
  weight: number;
}

/** Name, band and score weight of each technique, in the order the rater tries them (easiest first). */
export const SUDOKU_TECHNIQUES: readonly TechniqueBand[] = Object.freeze([
  { name: 'hiddenSingle', band: 'easy', weight: 1 },
  { name: 'nakedSingle', band: 'easy', weight: 2 },
  { name: 'pointing', band: 'medium', weight: 6 },
  { name: 'boxLineReduction', band: 'medium', weight: 6 },
  { name: 'nakedPair', band: 'medium', weight: 8 },
  { name: 'hiddenPair', band: 'medium', weight: 10 },
  { name: 'nakedTriple', band: 'hard', weight: 15 },
  { name: 'hiddenTriple', band: 'hard', weight: 18 },
  { name: 'xWing', band: 'hard', weight: 20 },
  { name: 'skyscraper', band: 'hard', weight: 22 },
  { name: 'twoStringKite', band: 'hard', weight: 22 },
  { name: 'swordfish', band: 'expert', weight: 30 },
  { name: 'xyWing', band: 'expert', weight: 30 },
  { name: 'xyzWing', band: 'expert', weight: 35 },
].map((t) => Object.freeze(t as TechniqueBand)));
