import type { MazeAlgorithm, MazeEndpoints } from './types';

export type MazeDifficulty = 'easy' | 'medium' | 'hard';

export interface MazePreset {
  /** Cells across; the book builder picks a value in range to suit the trim size. */
  cols: { min: number; max: number };
  /** Cells down. */
  rows: { min: number; max: number };
  algorithm: MazeAlgorithm;
  endpoints: MazeEndpoints;
}

/**
 * Difficulty comes mostly from grid density (more, smaller cells on the same page).
 * Easy: small backtracker mazes with long, wide-open corridors, for kids. Medium: a
 * mid-size uniform (Wilson) maze. Hard: a large, dense Wilson maze whose exit is the
 * boundary cell farthest from the entrance. Ranges keep rows ≥ cols for portrait pages.
 */
export const mazePresets: Readonly<Record<MazeDifficulty, MazePreset>> = {
  easy: {
    cols: { min: 8, max: 15 },
    rows: { min: 10, max: 20 },
    algorithm: 'backtracker',
    endpoints: 'corners',
  },
  medium: {
    cols: { min: 16, max: 28 },
    rows: { min: 21, max: 36 },
    algorithm: 'wilson',
    endpoints: 'corners',
  },
  hard: {
    cols: { min: 29, max: 50 },
    rows: { min: 37, max: 65 },
    algorithm: 'wilson',
    endpoints: 'farthest',
  },
};
