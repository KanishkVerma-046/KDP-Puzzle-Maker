import { createRng } from '../rng';
import { CARVERS } from './algorithms';
import { mazeGrid, WALL } from './grid';
import { bfs, farthestExit, measure, pathTo } from './solve';
import type {
  MazeAlgorithm,
  MazeEndpoints,
  MazeOpening,
  MazeOptions,
  MazeResult,
  MazeSettings,
} from './types';

/**
 * Bump when an algorithm change alters the output for existing settings and seeds, and
 * add a CHANGELOG.md entry. Old algorithms are not kept.
 */
export const MAZE_OUTPUT_VERSION = 1;

export const MIN_MAZE_SIZE = 2;
export const MAX_MAZE_SIZE = 100;

export const MAZE_ALGORITHMS: readonly MazeAlgorithm[] = Object.freeze(['backtracker', 'wilson', 'prim']);
export const MAZE_ENDPOINTS: readonly MazeEndpoints[] = Object.freeze(['corners', 'farthest']);

/**
 * Generates a perfect rectangular maze (exactly one path between any two cells). Pure
 * and deterministic: the same options always give the same maze.
 *
 * The chosen algorithm carves the maze with `fork('carve')` of the seed's RNG. The
 * entrance is the top wall of the top-left cell; the exit is the bottom wall of the
 * bottom-right cell ('corners') or the outer wall of the boundary cell farthest from
 * the entrance ('farthest'). The solution is found by breadth-first search.
 */
export function generateMaze(options: MazeOptions): MazeResult {
  const settings: MazeSettings = {
    cols: resolveSize('cols', options.cols),
    rows: resolveSize('rows', options.rows),
    algorithm: resolveAlgorithm(options.algorithm),
    endpoints: resolveEndpoints(options.endpoints),
  };
  const { cols, rows, algorithm, endpoints } = settings;
  const grid = mazeGrid(cols, rows);
  const cells = CARVERS[algorithm](grid, createRng(options.seed).fork('carve'));

  const start = 0;
  const { dist, parent } = bfs(grid, cells, start);
  const entrance: MazeOpening = { cell: start, side: 'N' };
  const exit: MazeOpening =
    endpoints === 'corners' ? { cell: grid.cellCount - 1, side: 'S' } : farthestExit(grid, dist, start);
  for (const { cell, side } of [entrance, exit]) cells[cell] &= ~WALL[side];

  const solutionPath = pathTo(parent, exit.cell);
  return {
    cols,
    rows,
    cells,
    start,
    end: exit.cell,
    openings: [entrance, exit],
    solutionPath,
    metrics: measure(grid, cells, solutionPath, start, exit.cell),
    seed: options.seed,
    settings,
    outputVersion: MAZE_OUTPUT_VERSION,
  };
}

function resolveSize(name: 'cols' | 'rows', value: number): number {
  if (!Number.isInteger(value) || value < MIN_MAZE_SIZE || value > MAX_MAZE_SIZE) {
    throw new Error(
      `${name} must be a whole number from ${MIN_MAZE_SIZE} to ${MAX_MAZE_SIZE}, got ${value}.`,
    );
  }
  return value;
}

function resolveAlgorithm(algorithm: MazeAlgorithm): MazeAlgorithm {
  if (!MAZE_ALGORITHMS.includes(algorithm)) {
    throw new Error(
      `Unknown maze algorithm "${String(algorithm)}". Use ${MAZE_ALGORITHMS.map((a) => `"${a}"`).join(', ')}.`,
    );
  }
  return algorithm;
}

function resolveEndpoints(endpoints: MazeEndpoints | undefined): MazeEndpoints {
  if (endpoints === undefined) return 'corners';
  if (!MAZE_ENDPOINTS.includes(endpoints)) {
    throw new Error(`Unknown endpoints rule "${String(endpoints)}". Use "corners" or "farthest".`);
  }
  return endpoints;
}
