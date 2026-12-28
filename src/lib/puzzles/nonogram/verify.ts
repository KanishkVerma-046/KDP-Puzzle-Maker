import { cluesOf } from './clues';
import { NONOGRAM_MAX_RUNS } from './limits';
import { solveNonogram } from './solve';
import type { NonogramResult } from './types';

export function verifyNonogram(puzzle: NonogramResult): { ok: boolean; problems: string[] } {
  const { rows, rowClues, colClues, settings } = puzzle;
  const size = settings.size;
  const problems: string[] = [];
  if (rows.length !== size || rows.some((row) => row.length !== size || /[^#.]/.test(row))) {
    return { ok: false, problems: [`The grid is not ${size} by ${size} shaded and blank squares.`] };
  }
  if (JSON.stringify(cluesOf(rows)) !== JSON.stringify({ rowClues, colClues })) problems.push('The numbers don’t match the grid.');
  if ([...rowClues, ...colClues].some((runs) => runs.length > NONOGRAM_MAX_RUNS[size])) problems.push('A line has too many numbers.');
  const solution = solveNonogram(rowClues, colClues);
  if (!solution.solved) problems.push('The numbers don’t solve line by line.');
  else if (solution.cells.some((row, r) => row.map((v) => (v ? '#' : '.')).join('') !== rows[r])) problems.push('The numbers solve to another grid.');
  return { ok: problems.length === 0, problems };
}
