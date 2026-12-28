import { runsOf } from './solve';

export function cluesOf(rows: readonly string[]): { rowClues: number[][]; colClues: number[][] } {
  const grid = rows.map((row) => Array.from(row, (ch) => (ch === '#' ? 1 : 0)));
  return { rowClues: grid.map(runsOf), colClues: grid[0]!.map((_, c) => runsOf(grid.map((row) => row[c]!))) };
}
