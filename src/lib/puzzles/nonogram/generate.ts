import { createRng, type Rng } from '../rng';
import { cluesOf } from './clues';
import { isNonogramSize, isNonogramSource, NONOGRAM_MAX_RUNS, NONOGRAM_SIZES, type NonogramSize } from './limits';
import { NONOGRAM_PICTURES } from './pictures';
import { solveNonogram } from './solve';
import type { NonogramOptions, NonogramResult } from './types';

export const NONOGRAM_OUTPUT_VERSION = 1;

/** Patterns tried, and single-square changes tried on each: the bound on the work. */
const STARTS = 60;
const REPAIRS = 60;

export class NonogramError extends Error {
  override name = 'NonogramError';
}

/** The ids of `count` different pictures of a size, in the order a set uses them. */
export function pickPictures(size: NonogramSize, count: number, seed: number): string[] {
  const all = NONOGRAM_PICTURES[size].map((p) => p.id);
  if (count > all.length) throw new NonogramError(`There are ${all.length} pictures at ${size} × ${size}, not ${count}.`);
  return createRng(seed).fork(`pictures-${size}`).shuffle(all).slice(0, count);
}

/**
 * A random left-right mirrored pattern that solves line by line: where the solver sticks,
 * one unsettled square (and its mirror) is shaded or cleared, and it tries again.
 */
function randomRows(size: NonogramSize, rng: Rng): string[] {
  const half = Math.ceil(size / 2);
  const maxRuns = NONOGRAM_MAX_RUNS[size];
  for (let start = 0; start < STARTS; start++) {
    const draw = rng.fork(`start-${start}`);
    const grid = Array.from({ length: size }, () => Array<number>(size).fill(0));
    const set = (r: number, c: number, value: number) => (grid[r]![c] = grid[r]![size - 1 - c] = value);
    for (let r = 0; r < size; r++) for (let c = 0; c < half; c++) set(r, c, draw.bool(0.6) ? 1 : 0);
    for (let repair = 0; repair < REPAIRS; repair++) {
      const rows = grid.map((row) => row.map((v) => (v ? '#' : '.')).join(''));
      const { rowClues, colClues } = cluesOf(rows);
      const solution = solveNonogram(rowClues, colClues);
      const tidy = [...rowClues, ...colClues].every((runs) => runs.length >= 1 && runs.length <= maxRuns);
      const shaded = grid.flat().filter(Boolean).length / (size * size);
      if (solution.solved && tidy && shaded >= 0.4 && shaded <= 0.75) return rows;
      // Unsettled squares first; on a solved but untidy grid, any square.
      const open = solution.cells.flatMap((row, r) => row.flatMap((v, c) => (v === -1 && c < half ? [r * size + c] : [])));
      const at = open.length ? draw.pick(open) : draw.int(0, size - 1) * size + draw.int(0, half - 1);
      const r = Math.floor(at / size);
      const c = at % size;
      set(r, c, grid[r]![c] ? 0 : 1);
    }
  }
  throw new NonogramError(`Could not make a ${size} × ${size} pattern with one solution from this seed. Try another seed or size.`);
}

/** A nonogram whose numbers the line solver finishes: one solution, no guessing. */
export function generateNonogram({ size = 10, source = 'pictures', picture, deck, seed }: NonogramOptions): NonogramResult {
  if (!isNonogramSize(size)) throw new NonogramError(`A nonogram grid is ${NONOGRAM_SIZES.join(', ')} squares across, not ${size}.`);
  if (!isNonogramSource(source)) throw new NonogramError(`Unknown nonogram source "${source}".`);
  const found =
    source === 'pictures'
      ? NONOGRAM_PICTURES[size].find((p) => p.id === (picture ?? (deck ? pickPictures(size, deck.place + 1, deck.seed)[deck.place] : pickPictures(size, 1, seed)[0])))
      : null;
  if (found === undefined) throw new NonogramError(`There is no ${size} × ${size} picture called "${picture}".`);
  const rows = found ? [...found.rows] : randomRows(size, createRng(seed));
  return {
    rows,
    ...cluesOf(rows),
    picture: found?.id ?? null,
    name: found?.name ?? null,
    seed,
    settings: { size, source },
    outputVersion: NONOGRAM_OUTPUT_VERSION,
  };
}
