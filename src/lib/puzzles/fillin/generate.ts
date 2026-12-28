import { createRng, type Rng } from '../rng';
import { layoutSpaces } from './layout';
import { FILLIN_SIZES, FILLIN_SPECS, isFillinSize } from './limits';
import { countFillins } from './solve';
import type { FillinEntry, FillinOptions, FillinResult, FillinSpace } from './types';

export const FILLIN_OUTPUT_VERSION = 1;

/** Grid shapes tried, and sets of digits tried on each, before giving up: the bound on the work. */
const LAYOUTS = 40;
const FILLS = 10;

export class FillinError extends Error {
  override name = 'FillinError';
}

/** Random digits for the open cells; no number starts with 0. */
function fill(size: number, spaces: readonly FillinSpace[], rng: Rng): FillinEntry[] {
  const digits = new Map<number, string>();
  const cellOf = ({ row, col, direction }: FillinSpace, i: number) => (direction === 'across' ? row * size + col + i : (row + i) * size + col);
  for (const space of spaces) digits.set(cellOf(space, 0), String(rng.int(1, 9)));
  return spaces.map((space) => ({
    ...space,
    number: Array.from({ length: space.length }, (_, i) => {
      const cell = cellOf(space, i);
      let digit = digits.get(cell);
      if (digit === undefined) digits.set(cell, (digit = String(rng.int(0, 9))));
      return digit;
    }).join(''),
  }));
}

export function gridRows(size: number, entries: readonly FillinEntry[]): string[] {
  const grid = Array.from({ length: size }, () => Array.from({ length: size }, () => '.'));
  for (const { row, col, direction, number } of entries) {
    [...number].forEach((digit, i) => (grid[direction === 'across' ? row : row + i]![direction === 'across' ? col + i : col] = digit));
  }
  return grid.map((cells) => cells.join(''));
}

/**
 * A number fill-in: a connected criss-cross grid and the numbers that fill it in exactly one
 * way. Every candidate is counted by the solver and kept only when it has one solution.
 */
export function generateFillin({ size = 13, seed }: FillinOptions): FillinResult {
  if (!isFillinSize(size)) throw new FillinError(`A number fill-in grid is ${FILLIN_SIZES.join(', ')} cells across, not ${size}.`);
  const spec = FILLIN_SPECS[size];
  const rng = createRng(seed);
  for (let layout = 0; layout < LAYOUTS; layout++) {
    const spaces = layoutSpaces(size, spec, rng.fork(`layout-${layout}`));
    if (spaces.length < spec.minNumbers) continue;
    for (let attempt = 0; attempt < FILLS; attempt++) {
      const entries = fill(size, spaces, rng.fork(`digits-${layout}-${attempt}`));
      const numbers = entries.map((e) => e.number);
      if (new Set(numbers).size !== numbers.length) continue;
      const solved = countFillins(spaces, numbers);
      if (!solved.complete || solved.count !== 1) continue;
      return { rows: gridRows(size, entries), entries, seed, settings: { size }, outputVersion: FILLIN_OUTPUT_VERSION };
    }
  }
  throw new FillinError(`Could not make a ${size} × ${size} fill-in with one solution from this seed. Try another seed or size.`);
}
