import type { SudokuDifficulty, Technique } from './types';

/*
 * The difficulty bands and the technique table (name, band, score weight), apart from the
 * solving code in techniques.ts, so pages can show them without bundling the engine.
 */

export const DIFFICULTIES: readonly SudokuDifficulty[] = Object.freeze(['easy', 'medium', 'hard', 'expert']);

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
