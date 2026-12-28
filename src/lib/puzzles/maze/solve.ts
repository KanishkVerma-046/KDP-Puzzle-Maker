import { circleCells, type CircleGrid } from './circle';
import { hexOnEdge, outerSides, passages, type MazeGrid } from './grid';
import type { AnySide, HexSide, MazeEndpoints, MazeMetrics, MazeOpening, Side } from './types';

export interface Distances {
  /** Steps from the source cell; −1 if unreachable. */
  dist: Int32Array;
  /** The previous cell on the shortest path from the source; −1 for the source. */
  parent: Int32Array;
}

/** Breadth-first search over open passages from `from`. */
export function bfs(grid: MazeGrid<AnySide>, cells: readonly number[], from: number): Distances {
  const dist = new Int32Array(grid.cellCount).fill(-1);
  const parent = new Int32Array(grid.cellCount).fill(-1);
  dist[from] = 0;
  const queue = [from];
  for (let q = 0; q < queue.length; q++) {
    const cell = queue[q];
    for (const { cell: next } of passages(grid, cells, cell)) {
      if (dist[next] !== -1) continue;
      dist[next] = dist[cell] + 1;
      parent[next] = cell;
      queue.push(next);
    }
  }
  return { dist, parent };
}

/** Cells from the BFS source to `end`, following `parent` back. */
export function pathTo(parent: Int32Array, end: number): number[] {
  const path: number[] = [];
  for (let cell = end; cell !== -1; cell = parent[cell]) path.push(cell);
  return path.reverse();
}

/** Outer side preferred for an exit, so corners open downward like 'corners'. */
const EXIT_PREFERENCE: readonly Side[] = ['S', 'E', 'W', 'N'];

/**
 * The exit for 'farthest': the boundary cell (other than `start`) with the longest path
 * from the start, ties to the highest cell index, opening its outer wall (S, E, W, then
 * N if it has several).
 */
export function farthestExit(grid: MazeGrid, dist: Int32Array, start: number): MazeOpening {
  let best = -1;
  for (let i = 0; i < grid.cellCount; i++) {
    if (i === start || outerSides(grid, i).length === 0) continue;
    if (best === -1 || dist[i] >= dist[best]) best = i;
  }
  const outer = outerSides(grid, best);
  const side = EXIT_PREFERENCE.find((s) => outer.includes(s));
  if (side === undefined) throw new Error('unreachable: a boundary cell has an outer side');
  return { cell: best, side };
}

/** Whether `side` of `cell` faces the edge of the cols × rows area (where a Start or Finish marker has room). */
export function onEdge({ cols, rows }: Pick<MazeGrid, 'cols' | 'rows'>, cell: number, side: Side): boolean {
  if (side === 'N') return cell < cols;
  if (side === 'S') return cell >= cols * (rows - 1);
  return side === 'W' ? cell % cols === 0 : cell % cols === cols - 1;
}

/**
 * A shaped maze's Start and Finish, both on the outline where it meets the edge of the area.
 * Start: the first such square of the top row, opening upwards. Finish: the last square of
 * the bottom row, opening downwards ('corners'), or the edge square with the longest path
 * from the Start ('farthest', ties and sides as for a rectangle).
 */
export function shapedStart(grid: MazeGrid): MazeOpening {
  return { cell: grid.mask!.indexOf(true), side: 'N' };
}

export function shapedExit(grid: MazeGrid, endpoints: MazeEndpoints, dist: Int32Array, start: number): MazeOpening {
  if (endpoints === 'corners') return { cell: grid.mask!.lastIndexOf(true), side: 'S' };
  let exit: MazeOpening | null = null;
  grid.mask!.forEach((inside, cell) => {
    if (!inside || cell === start || (exit && dist[cell]! < dist[exit.cell]!)) return;
    const side = EXIT_PREFERENCE.find((s) => onEdge(grid, cell, s));
    if (side) exit = { cell, side };
  });
  return exit!;
}

/** A hex maze's Start: the top left side of the top left cell. */
export const HEX_START: Readonly<MazeOpening> = Object.freeze({ cell: 0, side: 'N', face: 'NW' });

/** Outer side preferred for a hex maze's exit: downward, then sideways, then up. */
const HEX_EXIT_PREFERENCE: readonly HexSide[] = ['SE', 'SW', 'E', 'W', 'NE', 'NW'];
const FACING: Readonly<Record<HexSide, Side>> = { NE: 'N', NW: 'N', SE: 'S', SW: 'S', E: 'E', W: 'W' };

/**
 * A hex maze's Finish: the bottom right side of the bottom right cell ('corners'), or the
 * edge cell (hexOnEdge) with the longest path from the Start, ties to the highest index.
 */
export function hexExit(grid: MazeGrid<AnySide>, endpoints: MazeEndpoints, dist: Int32Array, start: number): MazeOpening {
  if (endpoints === 'corners') return { cell: grid.cellCount - 1, side: 'S', face: 'SE' };
  let exit: MazeOpening | null = null;
  for (let cell = 0; cell < grid.cellCount; cell++) {
    if (cell === start || (exit && dist[cell]! < dist[exit.cell]!)) continue;
    const face = HEX_EXIT_PREFERENCE.find((s) => hexOnEdge(grid, cell, s));
    if (face) exit = { cell, side: FACING[face], face };
  }
  return exit!;
}

/** A circular maze's Start: the outer arc of the first cell clockwise of the top. */
export function circleStart(rings: number): MazeOpening {
  const cell = circleCells(rings).findIndex((c) => c.ring === rings - 1);
  return { cell, side: 'N', rim: true };
}

/**
 * A circular maze's Finish, on the outer circle: opposite the Start, just past the bottom
 * ('corners'), or the cell of the lower half with the longest path from the Start, ties to
 * the highest index. The lower half keeps its label clear of the Start's.
 */
export function circleExit(grid: CircleGrid, endpoints: MazeEndpoints, dist: Int32Array): MazeOpening {
  const rings = grid.rows;
  const first = circleStart(rings).cell;
  const count = grid.cellCount - first;
  if (endpoints === 'corners') return { cell: first + count / 2, side: 'S', rim: true };
  let exit: MazeOpening | null = null;
  for (let index = count / 4; index < (3 * count) / 4; index++) {
    const cell = first + Math.ceil(index);
    if (exit && dist[cell]! < dist[exit.cell]!) continue;
    exit = { cell, side: cell - first < count / 2 ? 'E' : 'W', rim: true };
  }
  return exit!;
}

/** Score weight per junction on the solution path. */
const JUNCTION_WEIGHT = 3;

export function measure(
  grid: MazeGrid<AnySide>,
  cells: readonly number[],
  path: readonly number[],
  start: number,
  end: number,
): MazeMetrics {
  let deadEnds = 0;
  for (let i = 0; i < grid.cellCount; i++) {
    if (i !== start && i !== end && passages(grid, cells, i).length === 1) deadEnds++;
  }
  // Direction of each move as the side it leaves through (works for any grid shape).
  const moves = path
    .slice(1)
    // Outward is one direction, whichever of a ring cell's outer arcs it goes through.
    .map((cell, k) => grid.neighbours(path[k]).find((l) => l.cell === cell)?.side.replace(/^OUT\d$/, 'OUT'));
  let turns = 0;
  for (let k = 1; k < moves.length; k++) if (moves[k] !== moves[k - 1]) turns++;
  const junctions = path.filter((c) => passages(grid, cells, c).length >= 3).length;
  return {
    solutionLength: path.length,
    deadEnds,
    turns,
    junctions,
    score: path.length + turns + JUNCTION_WEIGHT * junctions,
  };
}
