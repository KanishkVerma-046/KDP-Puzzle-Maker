import { createRng } from '../rng';
import { FOUR_BY_FOUR_GRID_COUNT, SUDOKU_BOXES } from './bands';
import { geometry } from './geometry';
import type { SudokuDeck } from './types';

/*
 * The 4 × 4 deck (T20b). There are only 288 full 4 × 4 grids, so puzzles drawn at random
 * would soon share solutions (100 random grids repeat about 15 of them). Instead a job's
 * 4 × 4 items share one deck seed and take consecutive places: the deck is every grid,
 * shuffled by that seed, so the first 288 places all differ, and each item still needs only
 * its own options to be made (the makers cache items one by one).
 */

let grids: readonly (readonly number[])[] | null = null;

/** Every full 4 × 4 grid, in reading order of their digits (smallest first). */
export function allFourByFourGrids(): readonly (readonly number[])[] {
  if (grids) return grids;
  const geom = geometry(SUDOKU_BOXES[4]);
  const { n, cellCount, peers } = geom;
  const found: number[][] = [];
  const values = new Array<number>(cellCount).fill(0);
  const fill = (i: number) => {
    if (i === cellCount) {
      found.push(values.slice());
      return;
    }
    for (let d = 1; d <= n; d++) {
      const clash = peers[i]!.some((j) => j < i && values[j] === d);
      if (clash) continue;
      values[i] = d;
      fill(i + 1);
    }
    values[i] = 0;
  };
  fill(0);
  if (found.length !== FOUR_BY_FOUR_GRID_COUNT) throw new Error(`Found ${found.length} 4 × 4 grids, expected ${FOUR_BY_FOUR_GRID_COUNT}.`); // unreachable
  grids = Object.freeze(found.map((g) => Object.freeze(g)));
  return grids;
}

/** The solution grid at a deck place: every 4 × 4 grid, shuffled by the deck seed. */
export function deckGrid({ seed, index }: SudokuDeck): number[] {
  if (!Number.isInteger(index) || index < 0) throw new Error(`A deck index must be a whole number from 0, got ${index}.`);
  const all = allFourByFourGrids();
  const order = createRng(seed).shuffle(all.map((_, i) => i));
  return all[order[index % all.length]!]!.slice();
}
