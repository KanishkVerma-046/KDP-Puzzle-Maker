import type { Side } from './types';

/** Wall bits per side. A cell's walls are a bitmask of these; 15 = all four walls. */
export const WALL: Readonly<Record<Side, number>> = Object.freeze({ N: 1, E: 2, S: 4, W: 8 });

export const ALL_WALLS = 15;

export const SIDES: readonly Side[] = Object.freeze(['N', 'E', 'S', 'W']);

export const OPPOSITE: Readonly<Record<Side, Side>> = Object.freeze({ N: 'S', E: 'W', S: 'N', W: 'E' });

/** A neighbouring cell and the side of the current cell it lies across. */
export interface Link {
  cell: number;
  side: Side;
}

/**
 * The shape of a maze. Everything else (carving, solving, verifying) finds adjacent
 * cells only through `neighbours`, so masked shapes, circular and hex grids can slot in
 * later by supplying another grid.
 */
export interface MazeGrid {
  readonly cols: number;
  readonly rows: number;
  readonly cellCount: number;
  /** Adjacent cells in N, E, S, W order. Sides without a neighbour are outer walls. */
  neighbours(cell: number): readonly Link[];
}

/** A rectangular grid, cells row-major. Sizes are validated by the caller. */
export function mazeGrid(cols: number, rows: number): MazeGrid {
  const cellCount = cols * rows;
  const links: Link[][] = [];
  for (let i = 0; i < cellCount; i++) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const list: Link[] = [];
    if (r > 0) list.push({ cell: i - cols, side: 'N' });
    if (c < cols - 1) list.push({ cell: i + 1, side: 'E' });
    if (r < rows - 1) list.push({ cell: i + cols, side: 'S' });
    if (c > 0) list.push({ cell: i - 1, side: 'W' });
    links.push(list);
  }
  return { cols, rows, cellCount, neighbours: (cell) => links[cell] };
}

/** Sides of `cell` on the outer boundary (no neighbour), in N, E, S, W order. */
export function outerSides(grid: MazeGrid, cell: number): Side[] {
  const inner = grid.neighbours(cell).map((l) => l.side);
  return SIDES.filter((s) => !inner.includes(s));
}

/** Removes the wall between `cell` and its neighbour `link`, on both sides. */
export function carve(cells: number[], cell: number, link: Link): void {
  cells[cell] &= ~WALL[link.side];
  cells[link.cell] &= ~WALL[OPPOSITE[link.side]];
}

/** Neighbours reachable from `cell` (no wall on this cell's side between them). */
export function passages(grid: MazeGrid, cells: readonly number[], cell: number): Link[] {
  return grid.neighbours(cell).filter((l) => !(cells[cell] & WALL[l.side]));
}
