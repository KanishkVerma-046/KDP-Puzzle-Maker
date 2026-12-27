import { DIRECTION_VECTORS, DIRECTIONS, type Direction } from './directions';
import type { Cell } from './types';

export interface Occurrence {
  start: Cell;
  direction: Direction;
  cells: Cell[];
}

/**
 * Every place `word` reads in a flat row-major grid, in all 8 directions, as lists of
 * cell indexes, cells row by row and directions in `DIRECTIONS` order. A palindrome
 * read both ways over the same cells counts once, reading E, S, SE or SW.
 */
export function findInCells(
  letters: readonly string[],
  rows: number,
  cols: number,
  word: string,
): { direction: Direction; cells: number[] }[] {
  const found: { direction: Direction; cells: number[] }[] = [];
  const len = word.length;
  const first = word[0];
  const last = len - 1;
  const palindrome = [...word].reverse().join('') === word;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (letters[r * cols + c] !== first) continue;
      for (const direction of DIRECTIONS) {
        const { dRow, dCol } = DIRECTION_VECTORS[direction];
        const endR = r + dRow * last;
        const endC = c + dCol * last;
        if (endR < 0 || endR >= rows || endC < 0 || endC >= cols) continue;
        let k = 1;
        while (k < len && letters[(r + dRow * k) * cols + c + dCol * k] === word[k]) k++;
        if (k < len) continue;
        // The same cells read backwards: already found from the other end.
        if (palindrome && len > 1 && (dRow < 0 || (dRow === 0 && dCol < 0))) continue;
        const cells = Array.from({ length: len }, (_, i) => (r + dRow * i) * cols + c + dCol * i);
        found.push({ direction, cells });
      }
    }
  }
  return found;
}

/**
 * Every place a word reads along a shaped grid's lines once their gaps are skipped
 * (`gappedLines`), in either direction: only the readings that do jump a gap, as the others
 * are ordinary occurrences.
 */
export function findAcrossGaps(
  letters: readonly string[],
  lines: readonly (readonly number[])[],
  words: readonly string[],
  cols: number,
): { word: string; cells: number[] }[] {
  const jumps = (a: number, b: number) => Math.abs(Math.floor(a / cols) - Math.floor(b / cols)) > 1 || Math.abs((a % cols) - (b % cols)) > 1;
  const found: { word: string; cells: number[] }[] = [];
  for (const line of lines) {
    for (const cells of [line, [...line].reverse()]) {
      const text = cells.map((cell) => letters[cell]).join('');
      for (const word of words) {
        for (let at = text.indexOf(word); at !== -1; at = text.indexOf(word, at + 1)) {
          const run = cells.slice(at, at + word.length);
          if (run.some((cell, i) => i > 0 && jumps(run[i - 1]!, cell))) found.push({ word, cells: run });
        }
      }
    }
  }
  return found;
}

/** Every place `word` (uppercase) reads in `grid`, in all 8 directions. */
export function findOccurrences(grid: readonly (readonly string[])[], word: string): Occurrence[] {
  const rows = grid.length;
  const cols = rows === 0 ? 0 : grid[0].length;
  if (word.length === 0 || grid.some((row) => row.length !== cols)) return [];
  const toCell = (i: number): Cell => ({ row: Math.floor(i / cols), col: i % cols });
  return findInCells(grid.flat(), rows, cols, word).map(({ direction, cells }) => ({
    start: toCell(cells[0]),
    direction,
    cells: cells.map(toCell),
  }));
}
