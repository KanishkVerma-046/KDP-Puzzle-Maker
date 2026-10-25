// Hand-built test grids. Nothing here is copied from a website or book.

/**
 * A valid solved 9×9 grid from the shifted-rows formula: row r is 1–9 shifted by
 * 3·(r mod 3) + ⌊r/3⌋.
 */
export const PATTERN: readonly number[] = Array.from({ length: 81 }, (_, i) => {
  const r = Math.floor(i / 9);
  const c = i % 9;
  return ((r * 3 + Math.floor(r / 3) + c) % 9) + 1;
});

export const cell = (row: number, col: number): number => row * 9 + col;

/** `grid` with the given cells emptied. */
export function withHoles(grid: readonly number[], holes: readonly number[]): number[] {
  const out = grid.slice();
  for (const i of holes) out[i] = 0;
  return out;
}
