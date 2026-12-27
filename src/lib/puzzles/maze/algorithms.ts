import type { Rng } from '../rng';
import { ALL_WALLS, carve, type MazeGrid } from './grid';
import type { AnySide, MazeAlgorithm } from './types';

/**
 * Each algorithm carves a perfect maze (a spanning tree: every cell reachable, no
 * loops) into a grid that starts with every wall standing, and returns the wall
 * bitmasks. Neighbours are always taken in the grid's order before the RNG picks, so
 * the result depends only on the RNG.
 */
type Carver = (grid: MazeGrid<AnySide>, rng: Rng) => number[];

/**
 * Recursive backtracker, with an explicit stack (no recursion, so 100×100 cannot
 * overflow): walk to a random unvisited neighbour, carving as you go; at a dead end,
 * back up until a cell has an unvisited neighbour. Long winding corridors.
 */
function backtracker(grid: MazeGrid<AnySide>, rng: Rng): number[] {
  const cells = new Array<number>(grid.cellCount).fill(grid.allWalls ?? ALL_WALLS);
  const visited = new Uint8Array(grid.cellCount);
  const first = rng.int(0, grid.cellCount - 1);
  visited[first] = 1;
  const stack = [first];
  while (stack.length > 0) {
    const cell = stack[stack.length - 1];
    const fresh = grid.neighbours(cell).filter((l) => !visited[l.cell]);
    if (fresh.length === 0) {
      stack.pop();
      continue;
    }
    const link = rng.pick(fresh);
    carve(cells, cell, link);
    visited[link.cell] = 1;
    stack.push(link.cell);
  }
  return cells;
}

/**
 * Wilson's algorithm: from each cell not yet in the maze (in shuffled order), walk at
 * random until the walk hits the maze, remembering only the last exit from each cell
 * (which erases loops), then carve that path. Every perfect maze is equally likely.
 */
function wilson(grid: MazeGrid<AnySide>, rng: Rng): number[] {
  const cells = new Array<number>(grid.cellCount).fill(grid.allWalls ?? ALL_WALLS);
  const inMaze = new Uint8Array(grid.cellCount);
  const order = rng.shuffle(Array.from({ length: grid.cellCount }, (_, i) => i));
  inMaze[order[0]] = 1;
  const exitOf = new Int32Array(grid.cellCount);
  for (const from of order) {
    let cell = from;
    while (!inMaze[cell]) {
      const neighbours = grid.neighbours(cell);
      const k = rng.int(0, neighbours.length - 1);
      exitOf[cell] = k;
      cell = neighbours[k].cell;
    }
    for (cell = from; !inMaze[cell]; ) {
      const link = grid.neighbours(cell)[exitOf[cell]];
      carve(cells, cell, link);
      inMaze[cell] = 1;
      cell = link.cell;
    }
  }
  return cells;
}

/**
 * Randomized Prim's: grow the maze from one cell; each step takes a random frontier
 * cell (outside the maze, next to it) and joins it to a random neighbour inside.
 * Many short dead ends.
 */
function prim(grid: MazeGrid<AnySide>, rng: Rng): number[] {
  const OUT = 0;
  const FRONTIER = 1;
  const IN = 2;
  const cells = new Array<number>(grid.cellCount).fill(grid.allWalls ?? ALL_WALLS);
  const state = new Uint8Array(grid.cellCount);
  const frontier: number[] = [];
  const join = (cell: number) => {
    state[cell] = IN;
    for (const l of grid.neighbours(cell)) {
      if (state[l.cell] === OUT) {
        state[l.cell] = FRONTIER;
        frontier.push(l.cell);
      }
    }
  };
  join(rng.int(0, grid.cellCount - 1));
  while (frontier.length > 0) {
    const k = rng.int(0, frontier.length - 1);
    const cell = frontier[k];
    frontier[k] = frontier[frontier.length - 1];
    frontier.pop();
    const inside = grid.neighbours(cell).filter((l) => state[l.cell] === IN);
    carve(cells, cell, rng.pick(inside));
    join(cell);
  }
  return cells;
}

export const CARVERS: Readonly<Record<MazeAlgorithm, Carver>> = Object.freeze({
  backtracker,
  wilson,
  prim,
});
