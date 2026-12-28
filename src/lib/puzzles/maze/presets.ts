import type { MazeAlgorithm, MazeEndpoints } from './types';

export type MazeDifficulty = 'easy' | 'medium' | 'hard';

/** Who a maze is for: sets the smallest printed cell. */
export type MazeAudience = 'kids' | 'adults';

/** Smallest printed cell per audience, in inches: kids' mazes print large enough to draw a path in. */
export const MAZE_MIN_CELL_IN: Readonly<Record<MazeAudience, number>> = Object.freeze({ kids: 0.4, adults: 0.15 });

export interface MazePreset {
  /** Cells across; the book builder picks a value in range to suit the trim size. */
  cols: { min: number; max: number };
  /** Cells down. */
  rows: { min: number; max: number };
  algorithm: MazeAlgorithm;
  endpoints: MazeEndpoints;
  /** Smallest printed cell, in inches: 0.4 for kids, 0.15 for adults (the PDF fit check refuses smaller). */
  minCellSizeIn: number;
}

/**
 * Difficulty comes mostly from grid density (more, smaller cells on the same page).
 * Easy: small backtracker mazes with long, wide-open corridors, for kids. Medium: a
 * mid-size uniform (Wilson) maze. Hard: a large, dense Wilson maze whose exit is the
 * boundary cell farthest from the entrance. Ranges keep rows ≥ cols for portrait pages.
 * Sizes are checked against the PDF layout (T10b): each range's smallest maze fits all
 * four common trims (8.5×11, 8×10, 6×9, 5×8) at its minimum cell, in large print too,
 * and its largest fits 8.5 × 11; the builder takes the largest size that fits the trim.
 */
export const mazePresets: Readonly<Record<MazeDifficulty, MazePreset>> = {
  easy: {
    cols: { min: 8, max: 15 },
    rows: { min: 10, max: 20 },
    algorithm: 'backtracker',
    endpoints: 'corners',
    minCellSizeIn: MAZE_MIN_CELL_IN.kids,
  },
  medium: {
    cols: { min: 16, max: 28 },
    rows: { min: 21, max: 36 },
    algorithm: 'wilson',
    endpoints: 'corners',
    minCellSizeIn: MAZE_MIN_CELL_IN.adults,
  },
  hard: {
    cols: { min: 19, max: 45 },
    rows: { min: 29, max: 56 },
    algorithm: 'wilson',
    endpoints: 'farthest',
    minCellSizeIn: MAZE_MIN_CELL_IN.adults,
  },
};

/**
 * Kids' size ranges: the same levels (paths and Finish) at 0.4 in squares. Measured with
 * the PDF fit check (fitMaze, one maze per page, title and level heading): a kids' maze
 * tops out at 18 × 19 squares on Letter, 17 × 21 on A4 and 18 × 20 on 8.5 × 11 with a
 * corner Finish, and 16 × 19, 15 × 21 and 16 × 20 with a Farthest one (hard). Every range
 * fits whole on those three pages, and each level's middle is clearly bigger than the
 * one before (8 × 10, 11 × 14, 14 × 18). Smaller trims clamp to what fits.
 */
export const kidsMazeSizes: Readonly<Record<MazeDifficulty, Pick<MazePreset, 'cols' | 'rows'>>> = {
  easy: { cols: { min: 6, max: 9 }, rows: { min: 8, max: 11 } },
  medium: { cols: { min: 10, max: 12 }, rows: { min: 13, max: 15 } },
  hard: { cols: { min: 13, max: 15 }, rows: { min: 17, max: 19 } },
};

/** A level's preset for an audience: kids get their own sizes; both get the audience's smallest square. */
export function mazePresetFor(audience: MazeAudience, difficulty: MazeDifficulty): MazePreset {
  const preset = mazePresets[difficulty];
  const sizes = audience === 'kids' ? kidsMazeSizes[difficulty] : preset;
  return { ...preset, cols: sizes.cols, rows: sizes.rows, minCellSizeIn: MAZE_MIN_CELL_IN[audience] };
}

/**
 * A circular maze's rings for a level: how many circles it has, centre included, each one
 * passage deep. Measured with fitMaze on a Letter page, one maze a page, both Finish rules.
 */
export const mazeRings: Readonly<Record<MazeAudience, Readonly<Record<MazeDifficulty, number>>>> = Object.freeze({
  kids: { easy: 5, medium: 6, hard: 7 },
  adults: { easy: 10, medium: 14, hard: 18 },
});
