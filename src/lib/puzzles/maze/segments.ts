import { CIRCLE_BITS, circleCells, ringCounts } from './circle';
import { HEX_SIDES, hexGrid, SIDE_BITS, WALL } from './grid';
import type { MazeResult } from './types';

/**
 * A straight wall in cell units: x grows right (0…cols), y grows down (0…rows). Either
 * horizontal (y1 = y2, x1 < x2) or vertical (x1 = x2, y1 < y2); a hex maze's slope too.
 */
export interface WallSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/**
 * The maze's walls as vector lines for the PDF writer: runs of collinear wall edges are
 * merged into one segment, and the openings are gaps. Horizontal segments come first
 * (by y, then x), then vertical ones (by x, then y). An edge is drawn if either cell
 * beside it has the wall (verifyMaze checks that both agree).
 */
export function toWallSegments(maze: Pick<MazeResult, 'cols' | 'rows' | 'cells'>): WallSegment[] {
  const { cols, rows, cells } = maze;
  const at = (x: number, y: number) => cells[y * cols + x];
  const segments: WallSegment[] = [];

  // Edge from (x, y) to (x + 1, y): south of the cell above, north of the cell below.
  const horizontal = (x: number, y: number) =>
    (y > 0 && (at(x, y - 1) & WALL.S) !== 0) || (y < rows && (at(x, y) & WALL.N) !== 0);
  for (let y = 0; y <= rows; y++) {
    for (let x = 0; x < cols; ) {
      if (!horizontal(x, y)) {
        x++;
        continue;
      }
      const x1 = x;
      while (x < cols && horizontal(x, y)) x++;
      segments.push({ x1, y1: y, x2: x, y2: y });
    }
  }

  // Edge from (x, y) to (x, y + 1): east of the cell to the left, west of the one to the right.
  const vertical = (x: number, y: number) =>
    (x > 0 && (at(x - 1, y) & WALL.E) !== 0) || (x < cols && (at(x, y) & WALL.W) !== 0);
  for (let x = 0; x <= cols; x++) {
    for (let y = 0; y < rows; ) {
      if (!vertical(x, y)) {
        y++;
        continue;
      }
      const y1 = y;
      while (y < rows && vertical(x, y)) y++;
      segments.push({ x1: x, y1, x2: x, y2: y });
    }
  }
  return segments;
}

/** A hex field in units of one cell's width (flat to flat): its size and each cell's centre. */
export const HEX_SIDE = 1 / Math.sqrt(3);
const HEX_ROW = Math.sqrt(3) / 2;

export const hexFieldSize = (cols: number, rows: number): { width: number; height: number } => ({
  width: cols + (rows > 1 ? 0.5 : 0),
  height: (rows - 1) * HEX_ROW + 2 * HEX_SIDE,
});

export function hexCentre(cell: number, cols: number): { x: number; y: number } {
  const row = Math.floor(cell / cols);
  return { x: (cell % cols) + 0.5 + (row % 2) / 2, y: HEX_SIDE + row * HEX_ROW };
}

/** A hexagon's corners from its centre, clockwise from the top; side k of HEX_SIDES runs from corner k to k + 1. */
const CORNERS: readonly (readonly [number, number])[] = [
  [0, -HEX_SIDE],
  [0.5, -HEX_SIDE / 2],
  [0.5, HEX_SIDE / 2],
  [0, HEX_SIDE],
  [-0.5, HEX_SIDE / 2],
  [-0.5, -HEX_SIDE / 2],
];

/** A hex maze's walls, one line per standing side (a shared side once); the openings are gaps. */
export function toHexWallSegments(maze: Pick<MazeResult, 'cols' | 'rows' | 'cells'>): WallSegment[] {
  const { cols, rows, cells } = maze;
  const grid = hexGrid(cols, rows);
  return cells.flatMap((walls, i) => {
    const centre = hexCentre(i, cols);
    const next = new Map(grid.neighbours(i).map((l) => [l.side, l.cell]));
    return HEX_SIDES.flatMap((side, k): WallSegment[] => {
      const other = next.get(side);
      if (!(walls & SIDE_BITS[side]) || (other !== undefined && other < i)) return [];
      const [ax, ay] = CORNERS[k]!;
      const [bx, by] = CORNERS[(k + 1) % 6]!;
      return [{ x1: centre.x + ax, y1: centre.y + ay, x2: centre.x + bx, y2: centre.y + by }];
    });
  });
}

/** A wall along a circle of radius `r` rings, from angle `from` clockwise to `to` (radians from the top). */
export interface WallArc {
  r: number;
  from: number;
  to: number;
}

/** A radial wall at `angle`, from radius `from` out to `to`. */
export interface WallSpoke {
  angle: number;
  from: number;
  to: number;
}

/** Runs of standing places round a circle of `count` equal places, as [first, length]; a full circle is one run. */
function runs(standing: readonly boolean[]): [number, number][] {
  const count = standing.length;
  if (standing.every(Boolean)) return [[0, count]];
  const found: [number, number][] = [];
  standing.forEach((wall, i) => {
    if (!wall || standing[(i + count - 1) % count]) return;
    let length = 1;
    while (standing[(i + length) % count]) length++;
    found.push([i, length]);
  });
  return found;
}

/**
 * A circular maze's walls (rows = rings): arcs, neighbours on one circle merged, and radial
 * walls, those in one line merged. The openings are gaps.
 */
export function toCircleWalls(maze: Pick<MazeResult, 'rows' | 'cells'>): { arcs: WallArc[]; lines: WallSpoke[] } {
  const rings = maze.rows;
  const counts = ringCounts(rings);
  const places = circleCells(rings);
  const walls = places.map((_, i) => maze.cells[i]!);
  const start = counts.map((_, ring) => places.findIndex((c) => c.ring === ring));
  const round = 2 * Math.PI;
  const arcs: WallArc[] = [];
  // The circle of radius r is the inner side of ring r's cells; the last one, the outer side of the outer ring.
  for (let r = 1; r <= rings; r++) {
    const ring = Math.min(r, rings - 1);
    const bit = r < rings ? CIRCLE_BITS.IN : CIRCLE_BITS.OUT;
    const count = counts[ring]!;
    const standing = Array.from({ length: count }, (_, j) => (walls[start[ring]! + j]! & bit) !== 0);
    for (const [first, length] of runs(standing)) arcs.push({ r, from: (first / count) * round, to: ((first + length) / count) * round });
  }
  // Radial walls by angle, in the outer ring's sectors.
  const most = counts.at(-1)!;
  const lines: WallSpoke[] = [];
  for (let k = 0; k < most; k++) {
    let open: WallSpoke | null = null;
    for (let ring = 1; ring < rings; ring++) {
      const count = counts[ring]!;
      const step = most / count;
      // Cell j's clockwise wall is at (j + 1) sectors.
      const j = k % step === 0 ? (k / step + count - 1) % count : -1;
      if (j >= 0 && walls[start[ring]! + j]! & CIRCLE_BITS.CW) {
        if (open) open.to = ring + 1;
        else lines.push((open = { angle: (k / most) * round, from: ring, to: ring + 1 }));
      } else open = null;
    }
  }
  return { arcs, lines };
}
