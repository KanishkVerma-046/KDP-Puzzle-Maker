import type { CrosswordDirection } from './types';

/**
 * Crossword numbering: starting squares are numbered row by row, left to right; an across
 * and a down word starting on one square share its number. By number, across first.
 */
export function numberEntries<T extends { row: number; col: number; direction: CrosswordDirection }>(placed: readonly T[]): (T & { number: number })[] {
  const sorted = [...placed].sort((a, b) => a.row - b.row || a.col - b.col || (a.direction === 'across' ? -1 : 1));
  let number = 0;
  let last = '';
  return sorted.map((entry) => {
    const at = `${entry.row},${entry.col}`;
    if (at !== last) number++;
    last = at;
    return { ...entry, number };
  });
}
