import type { MazeAlgorithm, MazeEndpoints } from './types';

/*
 * The maze engine's option limits, in a leaf module so page code (settings, fit checks)
 * can read them without pulling in the generator.
 */

export const MIN_MAZE_SIZE = 2;
export const MAX_MAZE_SIZE = 100;
/** The fewest rings the tools offer for a circular maze (31 cells, about a 5 × 5 square maze). */
export const MIN_CIRCLE_RINGS = 4;

export const MAZE_ALGORITHMS: readonly MazeAlgorithm[] = Object.freeze(['backtracker', 'wilson', 'prim']);
export const MAZE_ENDPOINTS: readonly MazeEndpoints[] = Object.freeze(['corners', 'farthest']);
