/*
 * Shaped grids: which cells of a square `size` × `size` grid hold letters. Each shape is
 * original geometry on a unit square (x right, y down) that touches all four edges, so a
 * shaped puzzle has the same cell size as a square one of that size. Leaf module: page
 * code reads it without the engine.
 */

import type { Direction } from './directions';

export const SHAPE_IDS = ['heart', 'circle', 'star', 'diamond', 'tree', 'cross'] as const;
export type ShapeId = (typeof SHAPE_IDS)[number];

export const SHAPE_NAMES: Readonly<Record<ShapeId, string>> = {
  heart: 'Heart',
  circle: 'Circle',
  star: 'Star',
  diamond: 'Diamond',
  tree: 'Tree',
  cross: 'Cross',
};

/** The smallest grid at which each shape is still easy to recognise; smaller ones are refused. */
export const SHAPE_MIN_SIZE: Readonly<Record<ShapeId, number>> = {
  heart: 11,
  circle: 10,
  star: 13,
  diamond: 10,
  tree: 13,
  cross: 10,
};

/** The fewest words a shaped theme puzzle may take (a book section's smallest words per puzzle). */
export const SHAPE_MIN_THEME_WORDS = 5;

export const isShapeId = (value: unknown): value is ShapeId => (SHAPE_IDS as readonly unknown[]).includes(value);

type Point = readonly [number, number];
type Inside = (x: number, y: number) => boolean;

function polygon(points: readonly Point[]): Inside {
  return (x, y) => {
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [ax, ay] = points[i]!;
      const [bx, by] = points[j]!;
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    }
    return inside;
  };
}

/** A five-pointed star, stretched to the unit square. Its inner radius is wide, so its arms hold words. */
function starPoints(): Point[] {
  const points = Array.from({ length: 10 }, (_, i): Point => {
    const r = i % 2 === 0 ? 1 : 0.52;
    return [r * Math.sin((i * Math.PI) / 5), -r * Math.cos((i * Math.PI) / 5)];
  });
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const [width, height] = [Math.max(...xs) - left, Math.max(...ys) - top];
  return points.map(([x, y]) => [(x - left) / width, (y - top) / height]);
}

/** Right half of a three-tier conifer with its trunk, from the tip down; mirrored for the left. */
const TREE_HALF: readonly Point[] = [
  [0.5, 0],
  [0.74, 0.28],
  [0.63, 0.28],
  [0.85, 0.55],
  [0.72, 0.55],
  [1, 0.77],
  [1, 0.83],
  [0.62, 0.83],
  [0.62, 1],
];

const heart: Inside = (x, y) => {
  const u = (x - 0.5) * 2.27;
  const v = 1.22 - y * 2.2;
  return (u * u + v * v - 1) ** 3 - u * u * v ** 3 <= 0;
};

const SHAPES: Readonly<Record<Exclude<ShapeId, 'cross'>, Inside>> = {
  heart,
  circle: (x, y) => (x - 0.5) ** 2 + (y - 0.5) ** 2 <= 0.25,
  diamond: (x, y) => Math.abs(x - 0.5) + Math.abs(y - 0.5) <= 0.5,
  star: polygon(starPoints()),
  tree: polygon([...TREE_HALF, ...[...TREE_HALF].reverse().map(([x, y]): Point => [1 - x, y])]),
};

const masks = new Map<string, boolean[][]>();

/** The shape on a `size` × `size` grid: `true` for each cell that holds a letter, by row. */
export function shapeMask(shape: ShapeId, size: number): readonly (readonly boolean[])[] {
  return stretchedMask(shape, size, size);
}

/** Arms a third of the side wide, with the same margin each side: whether `i` is in the arm. */
function crossArm(side: number): (i: number) => boolean {
  let arm = Math.round(side / 3);
  if ((side - arm) % 2 !== 0) arm += arm > side / 3 ? -1 : 1;
  const from = (side - arm) / 2;
  return (i) => i >= from && i < from + arm;
}

/** The shape stretched to `cols` × `rows` cells (shaped mazes); square grids are `shapeMask`. */
export function stretchedMask(shape: ShapeId, cols: number, rows: number): readonly (readonly boolean[])[] {
  const key = `${shape}:${cols}x${rows}`;
  let mask = masks.get(key);
  if (mask) return mask;
  if (shape === 'cross') {
    const across = crossArm(cols);
    const down = crossArm(rows);
    mask = Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => down(r) || across(c)));
  } else {
    const inside = SHAPES[shape];
    // The share of each cell the shape covers, mirrored so both sides come out the same.
    const SAMPLES = 8;
    const covered = (r: number, c: number) => {
      let hits = 0;
      for (let i = 0; i < SAMPLES; i++) {
        for (let j = 0; j < SAMPLES; j++) {
          if (inside((c + (j + 0.5) / SAMPLES) / cols, (r + (i + 0.5) / SAMPLES) / rows)) hits++;
        }
      }
      return hits / SAMPLES ** 2;
    };
    const share = Array.from({ length: rows }, (_, r) => {
      const row = Array.from({ length: cols }, (_, c) => covered(r, c));
      return row.map((_, c) => row[Math.min(c, cols - 1 - c)]!);
    });
    const cells = share.map((row) => row.map((v) => v >= COVER[shape]));
    // A thin tip can cover no cell enough: keep its best cells, so the shape reaches all four edges.
    const across = (r: number) => Array.from({ length: cols }, (_, c): [number, number] => [r, c]);
    const down = (c: number) => Array.from({ length: rows }, (_, r): [number, number] => [r, c]);
    for (const places of [across(0), across(rows - 1), down(0), down(cols - 1)]) {
      if (places.some(([r, c]) => cells[r]![c])) continue;
      const best = Math.max(...places.map(([r, c]) => share[r]![c]!));
      for (const [r, c] of places) if (share[r]![c] === best) cells[r]![c] = true;
    }
    mask = cells;
  }
  masks.set(key, mask);
  return mask;
}

/** How much of a cell must be inside the shape for it to hold a letter; low keeps thin tips. */
const COVER: Readonly<Record<Exclude<ShapeId, 'cross'>, number>> = { heart: 0.45, circle: 0.45, diamond: 0.45, star: 0.4, tree: 0.45 };

/** Cells that hold letters. */
export const shapeCells = (shape: ShapeId, size: number): number => shapeMask(shape, size).flat().filter(Boolean).length;

/** Row and column steps of the four line axes: across, down and the two diagonals. */
const AXES: readonly (readonly [number, number])[] = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
];

/** Every straight line of the grid as cell indexes (row-major), in each axis. */
function gridLines(size: number): { axis: number; cells: number[] }[] {
  const lines: { axis: number; cells: number[] }[] = [];
  AXES.forEach(([dRow, dCol], axis) => {
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const before = { r: r - dRow, c: c - dCol };
        if (before.r >= 0 && before.c >= 0 && before.c < size) continue;
        const cells: number[] = [];
        for (let y = r, x = c; y < size && x >= 0 && x < size; y += dRow, x += dCol) cells.push(y * size + x);
        lines.push({ axis, cells });
      }
    }
  });
  return lines;
}

/** The axis each direction runs along. */
const AXIS_OF: Readonly<Record<Direction, number>> = { E: 0, W: 0, S: 1, N: 1, SE: 2, NW: 2, SW: 3, NE: 3 };

/** The longest word a shape can hold in these directions: its longest unbroken run of cells. */
export function longestRun(shape: ShapeId, size: number, directions: readonly Direction[]): number {
  const open = shapeMask(shape, size).flat();
  const axes = new Set(directions.map((d) => AXIS_OF[d]));
  let longest = 0;
  for (const { axis, cells } of gridLines(size)) {
    if (!axes.has(axis)) continue;
    let run = 0;
    for (const cell of cells) {
      run = open[cell] ? run + 1 : 0;
      longest = Math.max(longest, run);
    }
  }
  return longest;
}

/**
 * The lines on which a reader's eye can jump a gap in the shape: each line's letter cells,
 * in order, for every line (either axis or diagonal) that leaves the shape and comes back.
 */
export function gappedLines(shape: ShapeId, size: number): number[][] {
  const open = shapeMask(shape, size).flat();
  return gridLines(size).flatMap(({ cells }) => {
    const inside = cells.map((cell, i) => ({ cell, i })).filter(({ cell }) => open[cell]);
    const gapped = inside.some(({ i }, k) => k > 0 && i !== inside[k - 1]!.i + 1);
    return gapped ? [inside.map(({ cell }) => cell)] : [];
  });
}

/**
 * The shape's edge as closed loops of corner points [column, row] in cell units from the
 * grid's top left, clockwise on screen, straight runs as one segment. The drawn frame.
 */
export function shapeOutline(shape: ShapeId, size: number): [number, number][][] {
  const mask = shapeMask(shape, size);
  const open = (r: number, c: number) => mask[r]?.[c] === true;
  const key = (x: number, y: number) => y * (size + 1) + x;
  const edges = new Map<number, [number, number][]>();
  const add = (x: number, y: number, toX: number, toY: number) => {
    const list = edges.get(key(x, y));
    if (list) list.push([toX, toY]);
    else edges.set(key(x, y), [[toX, toY]]);
  };
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!open(r, c)) continue;
      if (!open(r - 1, c)) add(c, r, c + 1, r);
      if (!open(r, c + 1)) add(c + 1, r, c + 1, r + 1);
      if (!open(r + 1, c)) add(c + 1, r + 1, c, r + 1);
      if (!open(r, c - 1)) add(c, r + 1, c, r);
    }
  }
  const loops: [number, number][][] = [];
  for (let y = 0; y <= size; y++) {
    for (let x = 0; x <= size; x++) {
      while (edges.get(key(x, y))?.length) {
        const loop: [number, number][] = [];
        let [atX, atY] = [x, y];
        do {
          const [toX, toY] = edges.get(key(atX, atY))!.pop()!;
          loop.push([atX, atY]);
          [atX, atY] = [toX, toY];
        } while (atX !== x || atY !== y);
        const straight = (i: number) => {
          const [a, b, c] = [loop[(i + loop.length - 1) % loop.length]!, loop[i]!, loop[(i + 1) % loop.length]!];
          return (b[0] - a[0]) * (c[1] - b[1]) === (b[1] - a[1]) * (c[0] - b[0]);
        };
        loops.push(loop.filter((_, i) => !straight(i)));
      }
    }
  }
  return loops;
}
