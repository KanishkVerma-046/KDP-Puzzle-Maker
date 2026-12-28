import type { Link, MazeGrid } from './grid';
import type { CircleSide } from './types';

/*
 * A circular maze: concentric rings, each one unit deep, round a centre cell of radius 1.
 * Ring 0 is the centre; ring k (1…rings − 1) runs from radius k to k + 1 and is cut by radial
 * walls into sectors, so the maze's outer radius is its number of rings. Angles are in
 * radians from the top, clockwise. A ring has as many sectors as the one inside it, or twice
 * as many once the doubled sectors would still be a unit of arc wide: every passage is at
 * least one unit, and no cell is much more than two units round.
 */

/** Sectors of the first ring round the centre. */
const FIRST_RING = 6;

/** The cells in each ring, from the centre out. */
export function ringCounts(rings: number): number[] {
  const counts = [1];
  for (let ring = 1; ring < rings; ring++) {
    const before = ring === 1 ? FIRST_RING : counts[ring - 1]!;
    counts.push(ring > 1 && (2 * Math.PI * ring) / (2 * before) >= 1 ? 2 * before : before);
  }
  return counts;
}

/** Where each ring's first cell is numbered: cells are ring by ring from the centre, clockwise from the top. */
export function ringOffsets(counts: readonly number[]): number[] {
  const offsets = [0];
  for (const count of counts.slice(0, -1)) offsets.push(offsets.at(-1)! + count);
  return offsets;
}

export interface CircleCell {
  ring: number;
  index: number;
  /** Cells in its ring. */
  count: number;
}

export function circleCells(rings: number): CircleCell[] {
  return ringCounts(rings).flatMap((count, ring) => Array.from({ length: count }, (_, index) => ({ ring, index, count })));
}

/** Wall bits of a cell's sides: inner arc, the two radial walls, and the arcs outward. */
export const CIRCLE_BITS: Readonly<Record<CircleSide, number>> = Object.freeze({
  IN: 1, CW: 2, CCW: 4, OUT: 8, OUT2: 16, OUT3: 32, OUT4: 64, OUT5: 128, OUT6: 256,
});

const OUT_SIDES: readonly CircleSide[] = ['OUT', 'OUT2', 'OUT3', 'OUT4', 'OUT5', 'OUT6'];
const ALL = Object.values(CIRCLE_BITS).reduce((a, b) => a | b, 0);

export interface CircleLink extends Link<CircleSide> {
  /** The side the neighbour sees this cell from. */
  back: CircleSide;
  bit: number;
}

export interface CircleGrid extends MazeGrid<CircleSide> {
  neighbours(cell: number): readonly CircleLink[];
  /** The bits of the sides a cell has: its links', and the outer arc on the last ring. */
  walls(cell: number): number;
  outer(cell: number): readonly CircleSide[];
}

export function circleGrid(rings: number): CircleGrid {
  const counts = ringCounts(rings);
  const offsets = ringOffsets(counts);
  const cells = circleCells(rings);
  const link = (cell: number, side: CircleSide, back: CircleSide): CircleLink => ({ cell, side, back, bit: CIRCLE_BITS[side] });
  const links = cells.map(({ ring, index, count }): CircleLink[] => {
    const list: CircleLink[] = [];
    if (ring > 0) {
      // The centre numbers its ways out by sector; a split cell has two children.
      const parent = ring === 1 ? 0 : offsets[ring - 1]! + Math.floor((index * counts[ring - 1]!) / count);
      const child = ring === 1 ? index : index % (count / counts[ring - 1]!);
      list.push(link(parent, 'IN', OUT_SIDES[child]!));
      list.push(link(offsets[ring]! + ((index + 1) % count), 'CW', 'CCW'));
    }
    if (ring < rings - 1) {
      const next = counts[ring + 1]!;
      const ratio = next / count;
      for (let k = 0; k < ratio; k++) list.push(link(offsets[ring + 1]! + index * ratio + k, OUT_SIDES[k]!, 'IN'));
    }
    if (ring > 0) list.push(link(offsets[ring]! + ((index + count - 1) % count), 'CCW', 'CW'));
    return list;
  });
  const outer = cells.map((c): CircleSide[] => (c.ring === rings - 1 ? ['OUT'] : []));
  const walls = links.map((list, i) => list.reduce((bits, l) => bits | l.bit, outer[i]!.length ? CIRCLE_BITS.OUT : 0));
  return {
    cols: rings,
    rows: rings,
    cellCount: cells.length,
    allWalls: ALL,
    neighbours: (cell) => links[cell]!,
    walls: (cell) => walls[cell]!,
    outer: (cell) => outer[cell]!,
  };
}
