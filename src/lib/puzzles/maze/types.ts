import type { Seed } from '../rng';
import type { ShapeId } from '../wordsearch/shapes';

/**
 * 'backtracker': recursive backtracker (long winding corridors, few dead ends).
 * 'wilson': loop-erased random walks (uniform over all mazes, more branching).
 * 'prim': randomized Prim's (many short dead ends).
 */
export type MazeAlgorithm = 'backtracker' | 'wilson' | 'prim';

/**
 * 'corners': start top-left (opening in the top wall), end bottom-right (opening in the
 * bottom wall). 'farthest': same start; the end is the boundary cell farthest from it.
 */
export type MazeEndpoints = 'corners' | 'farthest';

/** A side of a square cell; rows grow downward. */
export type Side = 'N' | 'E' | 'S' | 'W';

/** A side of a hexagon cell, and of either kind of cell. */
export type HexSide = 'NE' | 'E' | 'SE' | 'SW' | 'W' | 'NW';
export type AnySide = Side | HexSide;

/**
 * 'hex': pointy-topped hexagons in rows, each odd row half a cell to the right (a rectangular
 * field of cols x rows). Absent: square cells.
 */
export type MazeCellStyle = 'hex';

/** A gap in the outer wall: `side` of `cell`. */
export interface MazeOpening {
  cell: number;
  /** The way the opening faces; for a square, the side that is open. */
  side: Side;
  /** Hexagons only: the side that is open. */
  face?: HexSide;
}

export interface MazeMetrics {
  /** Cells on the solution path, start and end included. */
  solutionLength: number;
  /** Cells with exactly one open passage, other than the start and end. */
  deadEnds: number;
  /** Changes of direction along the solution path. */
  turns: number;
  /** Cells on the solution path with three or more open passages (places to go wrong). */
  junctions: number;
  /** solutionLength + turns + 3 × junctions: for ordering mazes of one size (higher = harder). */
  score: number;
}

export interface MazeOptions {
  /** Cells across, 2–100. */
  cols: number;
  /** Cells down, 2–100. */
  rows: number;
  algorithm: MazeAlgorithm;
  seed: Seed;
  /** Default 'corners'. */
  endpoints?: MazeEndpoints;
  /** Only the squares inside this shape (shape.ts for the sizes that show it); absent, the whole rectangle. */
  shape?: ShapeId | undefined;
  /** Hexagonal cells; absent, squares. Not with a shape. */
  cellStyle?: MazeCellStyle | undefined;
}

/** Everything needed to regenerate a maze: `generateMaze({ ...settings, seed })`. */
export interface MazeSettings {
  cols: number;
  rows: number;
  algorithm: MazeAlgorithm;
  endpoints: MazeEndpoints;
  /** Absent for a rectangle, so rectangular results are as they were before shapes. */
  shape?: ShapeId;
  /** Absent for square cells, so their results are as they were before hexagons. */
  cellStyle?: MazeCellStyle;
}

export interface MazeResult {
  cols: number;
  rows: number;
  /**
   * Row-major wall bitmask per cell (N = 1, E = 2, S = 4, W = 8, and for hexagons NE = 16,
   * SE = 32, SW = 64, NW = 128; set = wall). 0 outside a shape.
   */
  cells: number[];
  start: number;
  end: number;
  /** The entrance (on `start`) and the exit (on `end`), already open in `cells`. */
  openings: [MazeOpening, MazeOpening];
  /** Cells from start to end (the only path, since the maze is perfect). */
  solutionPath: number[];
  metrics: MazeMetrics;
  seed: Seed;
  settings: MazeSettings;
  /** `MAZE_OUTPUT_VERSION` of the engine that made it. */
  outputVersion: number;
}
