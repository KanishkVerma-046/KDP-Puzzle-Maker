import { geometry, SUDOKU_9X9, type Geometry, type SudokuSize } from './geometry';
import { assertGrid } from './grid';

/** Number of set bits (candidates) in a mask. */
export function popcount(mask: number): number {
  let m = mask - ((mask >>> 1) & 0x55555555);
  m = (m & 0x33333333) + ((m >>> 2) & 0x33333333);
  return (((m + (m >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

/** Digit (1…n) of a single-bit mask. */
export const digitOf = (bit: number): number => 31 - Math.clz32(bit) + 1;

/**
 * Exhaustive search with bitmask candidates, filling the most-constrained empty cell
 * first and stopping once `limit` solutions are found. Returns the count (at most
 * `limit`) and the first solution found, if any. Conflicting givens give 0.
 */
export function search(
  puzzle: readonly number[],
  g: Geometry,
  limit: number,
): { count: number; first: number[] | null } {
  const { n, cellCount, full, rowOf, colOf, boxOf } = g;
  const values = puzzle.slice();
  const rows = new Array<number>(n).fill(0);
  const cols = new Array<number>(n).fill(0);
  const boxes = new Array<number>(n).fill(0);
  for (let i = 0; i < cellCount; i++) {
    const v = values[i];
    if (v === 0) continue;
    const bit = 1 << (v - 1);
    if ((rows[rowOf[i]] | cols[colOf[i]] | boxes[boxOf[i]]) & bit) return { count: 0, first: null };
    rows[rowOf[i]] |= bit;
    cols[colOf[i]] |= bit;
    boxes[boxOf[i]] |= bit;
  }

  let count = 0;
  let first: number[] | null = null;
  const solve = (): void => {
    let best = -1;
    let bestMask = 0;
    let bestCount = n + 1;
    for (let i = 0; i < cellCount; i++) {
      if (values[i] !== 0) continue;
      const mask = full & ~(rows[rowOf[i]] | cols[colOf[i]] | boxes[boxOf[i]]);
      const c = popcount(mask);
      if (c === 0) return; // dead end
      if (c < bestCount) {
        best = i;
        bestMask = mask;
        bestCount = c;
        if (c === 1) break;
      }
    }
    if (best === -1) {
      count++;
      if (!first) first = values.slice();
      return;
    }
    const r = rowOf[best];
    const c = colOf[best];
    const b = boxOf[best];
    for (let mask = bestMask; mask !== 0 && count < limit; mask &= mask - 1) {
      const bit = mask & -mask;
      values[best] = digitOf(bit);
      rows[r] |= bit;
      cols[c] |= bit;
      boxes[b] |= bit;
      solve();
      rows[r] &= ~bit;
      cols[c] &= ~bit;
      boxes[b] &= ~bit;
    }
    values[best] = 0;
  };
  solve();
  return { count, first };
}

/**
 * How many solutions `puzzle` (0 = empty) has, counting no further than `limit`
 * (default 2, enough to tell unique from ambiguous). 0 for conflicting givens or an
 * unsolvable grid. Throws on malformed input.
 */
export function countSolutions(
  puzzle: readonly number[],
  limit = 2,
  size: SudokuSize = SUDOKU_9X9,
): number {
  const g = geometry(size);
  assertGrid(puzzle, g, 'Puzzle');
  if (!Number.isInteger(limit) || limit < 1) {
    throw new Error(`limit must be a positive whole number, got ${limit}.`);
  }
  return search(puzzle, g, limit).count;
}

/**
 * The solution of a uniquely solvable puzzle, for answer keys. Throws if the puzzle has
 * no solution or more than one (an ambiguous puzzle has no single answer key).
 */
export function solveSudoku(puzzle: readonly number[], size: SudokuSize = SUDOKU_9X9): number[] {
  const g = geometry(size);
  assertGrid(puzzle, g, 'Puzzle');
  const { count, first } = search(puzzle, g, 2);
  if (count === 0 || !first) throw new Error('This sudoku has no solution.');
  if (count > 1) throw new Error('This sudoku has more than one solution, so it has no single answer.');
  return first;
}
