import { expect } from 'vitest';

/**
 * Runs `check` once for each of `count` deterministic seeds (1, 2, … count).
 * A failure is rethrown with the seed in the message, so it can be replayed.
 */
export function forEachSeed(count: number, check: (seed: number) => void): void {
  for (let seed = 1; seed <= count; seed++) {
    try {
      check(seed);
    } catch (err) {
      if (err instanceof Error) {
        err.message = `seed ${seed}: ${err.message}`;
        throw err;
      }
      throw new Error(`seed ${seed}: ${String(err)}`);
    }
  }
}

/** Runs `generate` twice with the same seed and asserts the results are deeply equal. */
export function expectDeterministic<T>(generate: (seed: number) => T, seed: number): void {
  expect(generate(seed), `generator is not deterministic for seed ${seed}`).toEqual(generate(seed));
}
