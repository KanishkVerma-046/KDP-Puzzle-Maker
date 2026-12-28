import { CIRCLE_BITS } from './circle';
import type { AnySide, HexSide, Side } from './types';

/** Wall bits per side. A cell's walls are a bitmask of these; 15 = all four walls. */
export const WALL: Readonly<Record<'N' | 'E' | 'S' | 'W', number>> = Object.freeze({ N: 1, E: 2, S: 4, W: 8 });

/** Every side's wall bit: hexagons' (they share E and W with squares) and ring cells' included. */
export const SIDE_BITS: Readonly<Record<AnySide, number>> = Object.freeze({ ...WALL, NE: 16, SE: 32, SW: 64, NW: 128, ...CIRCLE_BITS });

export const ALL_WALLS = 15;

export const SIDES: readonly Side[] = Object.freeze(['N', 'E', 'S', 'W']);

/** A hexagon's sides, clockwise from the top right. */
export const HEX_SIDES: readonly HexSide[] = Object.freeze(['NE', 'E', 'SE', 'SW', 'W', 'NW']);

export const HEX_ALL_WALLS = HEX_SIDES.reduce((bits, side) => bits | SIDE_BITS[side], 0);

export const OPPOSITE: Readonly<Record<Side, Side>> = Object.freeze({ N: 'S', E: 'W', S: 'N', W: 'E' });

/** The side a neighbour sees each side from, hexagons' included. */
export const ACROSS: Readonly<Record<Side | HexSide, AnySide>> = Object.freeze({ ...OPPOSITE, NE: 'SW', SW: 'NE', SE: 'NW', NW: 'SE' });

/** A neighbouring cell and the side of the current cell it lies across. */
export interface Link<S extends AnySide = Side> {
  cell: number;
  side: S;
  /** The side the neighbour sees it from, where the side alone doesn't say (rings). */
  back?: AnySide;
}

/**
 * The shape of a maze. Everything else (carving, solving, verifying) finds adjacent
 * cells only through `neighbours`, so masked shapes, hex and circular grids (circle.ts)
 * supply their own.
 */
export interface MazeGrid<S extends AnySide = Side> {
  readonly cols: number;
  readonly rows: number;
  readonly cellCount: number;
  /** A shaped grid's cells, row-major (`false` outside the shape: no neighbours, no walls). Absent for a rectangle. */
  readonly mask?: readonly boolean[];
  /** A cell's sides and its bitmask with every wall standing; absent for squares (SIDES, ALL_WALLS). */
  readonly sides?: readonly S[];
  readonly allWalls?: number;
  /** A cell's sides on the outer boundary, where they aren't just the sides without a neighbour. */
  outer?(cell: number): readonly S[];
  /** Adjacent cells in the order of its sides. Sides without a neighbour are outer walls. */
  neighbours(cell: number): readonly Link<S>[];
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

/** A field of pointy-topped hexagons, row-major, odd rows shifted half a cell right. */
export function hexGrid(cols: number, rows: number): MazeGrid<HexSide> {
  const cellCount = cols * rows;
  const links: Link<HexSide>[][] = [];
  for (let i = 0; i < cellCount; i++) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const shift = r % 2;
    const list: Link<HexSide>[] = [];
    const add = (side: HexSide, row: number, col: number) => {
      if (row >= 0 && row < rows && col >= 0 && col < cols) list.push({ cell: row * cols + col, side });
    };
    add('NE', r - 1, c + shift);
    add('E', r, c + 1);
    add('SE', r + 1, c + shift);
    add('SW', r + 1, c + shift - 1);
    add('W', r, c - 1);
    add('NW', r - 1, c + shift - 1);
    links.push(list);
  }
  return { cols, rows, cellCount, sides: HEX_SIDES, allWalls: HEX_ALL_WALLS, neighbours: (cell) => links[cell]! };
}

/**
 * Whether `side` of a hex cell faces the edge of the whole field, where a Start or Finish
 * marker has room: the top and bottom rows' slopes, an odd row's last cell's right side
 * and an even row's first cell's left side (the other ends sit in a half-cell notch).
 */
export function hexOnEdge({ cols, rows }: Pick<MazeGrid, 'cols' | 'rows'>, cell: number, side: HexSide): boolean {
  const r = Math.floor(cell / cols);
  if (side === 'NE' || side === 'NW') return r === 0;
  if (side === 'SE' || side === 'SW') return r === rows - 1;
  return side === 'E' ? r % 2 === 1 && cell % cols === cols - 1 : r % 2 === 0 && cell % cols === 0;
}

/** `grid` cut down to the cells of `mask`: only they have neighbours. */
export function maskedGrid(cols: number, rows: number, mask: readonly boolean[]): MazeGrid {
  const full = mazeGrid(cols, rows);
  const links = mask.map((inside, i) => (inside ? full.neighbours(i).filter((l) => mask[l.cell]) : []));
  return { cols, rows, cellCount: full.cellCount, mask, neighbours: (cell) => links[cell]! };
}

/** The mask's cells alone, numbered in row-major order: what the carving algorithms walk. */
export function compactGrid<S extends AnySide>(grid: MazeGrid<S>): { grid: MazeGrid<S>; cells: number[] } {
  const cells = Array.from({ length: grid.cellCount }, (_, i) => i).filter((i) => grid.mask?.[i] !== false);
  const index = new Map(cells.map((cell, k) => [cell, k]));
  const links = cells.map((cell) => grid.neighbours(cell).map((l) => ({ cell: index.get(l.cell)!, side: l.side })));
  return { grid: { cols: grid.cols, rows: grid.rows, cellCount: cells.length, neighbours: (k) => links[k]! }, cells };
}

/** Sides of `cell` on the outer boundary (no neighbour), in the grid's side order. */
export function outerSides<S extends AnySide>(grid: MazeGrid<S>, cell: number): S[] {
  if (grid.outer) return [...grid.outer(cell)];
  const inner = grid.neighbours(cell).map((l) => l.side);
  // Only a square grid leaves its sides out.
  return (grid.sides ?? (SIDES as readonly AnySide[] as readonly S[])).filter((s) => !inner.includes(s));
}

/** Removes the wall between `cell` and its neighbour `link`, on both sides. */
export function carve(cells: number[], cell: number, link: Link<AnySide>): void {
  cells[cell] &= ~SIDE_BITS[link.side];
  cells[link.cell] &= ~SIDE_BITS[link.back ?? ACROSS[link.side as Side | HexSide]];
}

/** Neighbours reachable from `cell` (no wall on this cell's side between them). */
export function passages<S extends AnySide>(grid: MazeGrid<S>, cells: readonly number[], cell: number): Link<S>[] {
  return grid.neighbours(cell).filter((l) => !(cells[cell] & SIDE_BITS[l.side]));
}
