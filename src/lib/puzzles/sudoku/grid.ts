import { geometry, SUDOKU_9X9, type Geometry, type SudokuSize } from './geometry';

/** Digit symbols in the string format: 1–9, then A–G for 10–16. */
const SYMBOLS = '123456789ABCDEFG';

/**
 * Throws, naming the problem, unless `grid` has one entry per cell, each a whole number
 * from 0 (empty) to n.
 */
export function assertGrid(grid: readonly number[], g: Geometry, name = 'Grid'): void {
  if (!Array.isArray(grid) || grid.length !== g.cellCount) {
    throw new Error(`${name} must have ${g.cellCount} cells, got ${grid?.length}.`);
  }
  grid.forEach((v, i) => {
    if (!Number.isInteger(v) || v < 0 || v > g.n) {
      throw new Error(`${name} cell ${i} is ${v}; cells must be 0 (empty) or 1–${g.n}.`);
    }
  });
}

/** The common one-line format: 81 characters for 9×9, '.' for empty. */
export function sudokuToString(grid: readonly number[], size: SudokuSize = SUDOKU_9X9): string {
  assertGrid(grid, geometry(size));
  return grid.map((v) => (v === 0 ? '.' : SYMBOLS[v - 1])).join('');
}

/** Reads the one-line format ('.' or '0' for empty); whitespace is ignored. */
export function sudokuFromString(text: string, size: SudokuSize = SUDOKU_9X9): number[] {
  const g = geometry(size);
  const chars = [...text.replace(/\s/g, '')];
  if (chars.length !== g.cellCount) {
    throw new Error(`A sudoku string needs ${g.cellCount} characters, got ${chars.length}.`);
  }
  return chars.map((ch, i) => {
    if (ch === '.' || ch === '0') return 0;
    const v = SYMBOLS.indexOf(ch.toUpperCase()) + 1;
    if (v < 1 || v > g.n) {
      throw new Error(`Character ${i} is "${ch}"; use 1–${SYMBOLS[g.n - 1]}, or "." or "0" for empty.`);
    }
    return v;
  });
}
