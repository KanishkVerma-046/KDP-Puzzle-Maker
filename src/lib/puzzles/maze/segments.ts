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
