import type { FillinSpace } from './types';

/**
 * Nodes a count may visit before it gives up (`complete: false`): the bound on a proof's
 * time. A puzzle from the generator takes a few hundred.
 */
export const FILLIN_NODE_LIMIT = 100_000;

export interface FillinCount {
  /** Ways to place the numbers, counted up to `limit`. */
  count: number;
  /** False when the search gave up, so `count` proves nothing. */
  complete: boolean;
  /** The first way found: each space's number. */
  first: string[] | null;
}

/**
 * Counts the ways to put every number in a space of its length, each number once, so that
 * crossing numbers share a digit. Backtracking, always filling the space with the fewest
 * numbers left; it needs nothing but the spaces and the numbers, as a solver has.
 */
export function countFillins(
  spaces: readonly FillinSpace[],
  numbers: readonly string[],
  { limit = 2, maxNodes = FILLIN_NODE_LIMIT }: { limit?: number; maxNodes?: number } = {},
): FillinCount {
  const none: FillinCount = { count: 0, complete: true, first: null };
  if (spaces.length !== numbers.length) return none;
  const ids = new Map<string, number>();
  const cells = spaces.map(({ row, col, direction, length }) =>
    Array.from({ length }, (_, i) => {
      const key = direction === 'across' ? `${row},${col + i}` : `${row + i},${col}`;
      let id = ids.get(key);
      if (id === undefined) ids.set(key, (id = ids.size));
      return id;
    }),
  );
  const grid: (string | undefined)[] = Array.from({ length: ids.size });
  const placed: (string | undefined)[] = Array.from({ length: spaces.length });
  const used = new Set<number>();
  const out: FillinCount = { count: 0, complete: true, first: null };
  let nodes = 0;

  const fitsIn = (space: number, number: string) => number.length === cells[space]!.length && cells[space]!.every((id, i) => grid[id] === undefined || grid[id] === number[i]);

  /** True when the search should stop. */
  const search = (left: number): boolean => {
    if (left === 0) {
      out.count++;
      out.first ??= placed.map((n) => n!);
      return out.count >= limit;
    }
    if (++nodes > maxNodes) {
      out.complete = false;
      return true;
    }
    let best = -1;
    let candidates: number[] = [];
    for (let s = 0; s < spaces.length; s++) {
      if (placed[s] !== undefined) continue;
      const fitting: number[] = [];
      for (let n = 0; n < numbers.length; n++) if (!used.has(n) && fitsIn(s, numbers[n]!)) fitting.push(n);
      if (best === -1 || fitting.length < candidates.length) {
        best = s;
        candidates = fitting;
        if (fitting.length === 0) return false;
      }
    }
    for (const n of candidates) {
      const number = numbers[n]!;
      const written = cells[best]!.filter((id) => grid[id] === undefined);
      cells[best]!.forEach((id, i) => (grid[id] = number[i]));
      placed[best] = number;
      used.add(n);
      const stop = search(left - 1);
      used.delete(n);
      placed[best] = undefined;
      for (const id of written) grid[id] = undefined;
      if (stop) return true;
    }
    return false;
  };
  search(spaces.length);
  return out;
}
