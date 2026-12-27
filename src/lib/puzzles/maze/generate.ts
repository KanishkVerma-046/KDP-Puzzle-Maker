import { createRng } from '../rng';
import { isShapeId, SHAPE_IDS, type ShapeId } from '../wordsearch/shapes';
import { CARVERS } from './algorithms';
import { compactGrid, hexGrid, maskedGrid, mazeGrid, SIDE_BITS, type MazeGrid } from './grid';
import { MAX_MAZE_SIZE, MAZE_ALGORITHMS, MAZE_ENDPOINTS, MIN_MAZE_SIZE } from './limits';
import { mazeMask, mazeShapeProblem } from './shape';
import { bfs, farthestExit, HEX_START, hexExit, measure, pathTo, shapedExit, shapedStart } from './solve';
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

export { MAX_MAZE_SIZE, MAZE_ALGORITHMS, MAZE_ENDPOINTS, MIN_MAZE_SIZE } from './limits';

/**
 * Generates a perfect rectangular maze (exactly one path between any two cells). Pure
 * and deterministic: the same options always give the same maze.
 *
 * The chosen algorithm carves the maze with `fork('carve')` of the seed's RNG. The
 * entrance is the top wall of the top-left cell; the exit is the bottom wall of the
 * bottom-right cell ('corners') or the outer wall of the boundary cell farthest from
 * the entrance ('farthest'). The solution is found by breadth-first search.
 *
 * With a `shape`, the same algorithms carve only the squares inside it, and Start and
 * Finish are on its outline (solve.ts). A rectangle draws the same numbers as before.
 *
 * With `cellStyle: 'hex'` the cells are a field of hexagons, carved by the same algorithms;
 * Start is the top left side of the first cell and Finish follows the same two rules.
 */
export function generateMaze(options: MazeOptions): MazeResult {
  const settings: MazeSettings = {
    cols: resolveSize('cols', options.cols),
    rows: resolveSize('rows', options.rows),
    algorithm: resolveAlgorithm(options.algorithm),
    endpoints: resolveEndpoints(options.endpoints),
  };
  const { cols, rows, algorithm, endpoints } = settings;
  const shape = resolveShape(options.shape, cols, rows);
  if (shape) settings.shape = shape;
  const hex = resolveCellStyle(options.cellStyle, shape);
  if (hex) settings.cellStyle = 'hex';
  const grid = hex ? hexGrid(cols, rows) : shape ? maskedGrid(cols, rows, mazeMask(shape, cols, rows)) : mazeGrid(cols, rows);
  // The square and shaped rules below are only reached with a square grid.
  const squares = grid as MazeGrid;
  const rng = createRng(options.seed).fork('carve');
  const cells = shape ? carveShape(squares, algorithm, rng) : CARVERS[algorithm](grid, rng);

  const entrance: MazeOpening = hex ? { ...HEX_START } : shape ? shapedStart(squares) : { cell: 0, side: 'N' };
  const start = entrance.cell;
  const { dist, parent } = bfs(grid, cells, start);
  const exit: MazeOpening = hex
    ? hexExit(grid, endpoints, dist, start)
    : shape
    ? shapedExit(squares, endpoints, dist, start)
    : endpoints === 'corners'
      ? { cell: grid.cellCount - 1, side: 'S' }
      : farthestExit(squares, dist, start);
  for (const { cell, side, face } of [entrance, exit]) cells[cell] &= ~SIDE_BITS[face ?? side];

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

/** The algorithm run on the shape's squares alone, put back in row-major order (no walls outside). */
function carveShape(grid: MazeGrid, algorithm: MazeAlgorithm, rng: ReturnType<typeof createRng>): number[] {
  const compact = compactGrid(grid);
  const cells = new Array<number>(grid.cellCount).fill(0);
  CARVERS[algorithm](compact.grid, rng).forEach((walls, k) => (cells[compact.cells[k]!] = walls));
  return cells;
}

function resolveShape(shape: ShapeId | undefined, cols: number, rows: number): ShapeId | undefined {
  if (shape === undefined) return undefined;
  if (!isShapeId(shape)) throw new Error(`Unknown maze shape "${String(shape)}". Use ${SHAPE_IDS.join(', ')}.`);
  const problem = mazeShapeProblem(shape, cols, rows);
  if (problem) throw new Error(`A ${shape} maze can’t be ${cols} × ${rows}: ${problem === 'small' ? 'too few squares to show the shape' : 'too stretched to show the shape'}.`);
  return shape;
}

function resolveCellStyle(style: 'hex' | undefined, shape: ShapeId | undefined): boolean {
  if (style === undefined) return false;
  if (style !== 'hex') throw new Error(`Unknown maze cell style "${String(style)}". Use "hex", or leave it out for squares.`);
  if (shape) throw new Error('Hexagon cells can’t be used with a maze shape.');
  return true;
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
