/**
 * The 8 compass directions a word can read in, as (row, column) steps. Rows grow
 * downwards, so S is +1 row and N is -1 row. The order of `DIRECTIONS` is canonical:
 * resolved settings list directions in this order, whatever order the caller used.
 */
export const DIRECTIONS = ['E', 'W', 'S', 'N', 'SE', 'NW', 'NE', 'SW'] as const;

export type Direction = (typeof DIRECTIONS)[number];

export const DIRECTION_VECTORS: Readonly<Record<Direction, { dRow: number; dCol: number }>> = {
  E: { dRow: 0, dCol: 1 },
  W: { dRow: 0, dCol: -1 },
  S: { dRow: 1, dCol: 0 },
  N: { dRow: -1, dCol: 0 },
  SE: { dRow: 1, dCol: 1 },
  NW: { dRow: -1, dCol: -1 },
  NE: { dRow: -1, dCol: 1 },
  SW: { dRow: 1, dCol: -1 },
};

/** The line a direction runs along (0–3). A direction and its reverse share an axis. */
export const DIRECTION_AXIS: Readonly<Record<Direction, number>> = {
  E: 0,
  W: 0,
  S: 1,
  N: 1,
  SE: 2,
  NW: 2,
  NE: 3,
  SW: 3,
};

export function isDirection(value: unknown): value is Direction {
  return (DIRECTIONS as readonly unknown[]).includes(value);
}
