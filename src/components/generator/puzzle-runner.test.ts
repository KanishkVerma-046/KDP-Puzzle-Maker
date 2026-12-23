import { describe, expect, it, vi } from 'vitest';
import { deriveSeed, generateSudoku } from '@lib/puzzles';
import { sudokuJobItems } from '@lib/tools/sudoku';
import { createPuzzleRunner } from './puzzle-runner';

/** While true, jobs never finish on their own: they wait for their abort signal (a run caught mid-way). */
let stall = false;
vi.mock('@lib/workers', async (importOriginal) => {
  const real = await importOriginal<typeof import('@lib/workers')>();
  return {
    ...real,
    createPuzzleClient: () => {
      const client = real.createPuzzleClient();
      return {
        ...client,
        run: (job: Parameters<typeof client.run>[0], callbacks: Parameters<typeof client.run>[1] = {}) =>
          stall
            ? new Promise<never>((_, reject) => callbacks.signal?.addEventListener('abort', () => reject(new DOMException('stopped', 'AbortError'))))
            : client.run(job, callbacks),
      };
    },
  };
});

const items = (perPage: 1 | 2 | 4 | 6, difficulty: 'easy' | 'medium' = 'easy') => sudokuJobItems({ difficulty, perPage });
const expected = (seed: number, n: number, difficulty = 'easy' as const) =>
  Array.from({ length: n }, (_, i) => generateSudoku({ difficulty, seed: deriveSeed(seed, `puzzle-${i + 1}`) }));

describe('createPuzzleRunner', () => {
  it('makes every item of a request, each seeded from the job seed and its label', async () => {
    const runner = createPuzzleRunner('sudoku', { debounceMs: 0 });
    runner.request({ seed: 9, items: items(4) });
    await vi.waitFor(() => expect(runner.results.value).toHaveLength(4), { timeout: 10_000 });
    expect(runner.results.value).toEqual(expected(9, 4));
    expect(runner.resultSeed.value).toBe(9);
    expect(runner.busy.value).toBe(false);
    expect(runner.progress.value).toBeNull();
  });

  it('serves a request whose items are all made already at once, with no run', async () => {
    const runner = createPuzzleRunner('sudoku', { debounceMs: 0 });
    runner.request({ seed: 9, items: items(4) });
    await vi.waitFor(() => expect(runner.results.value).toHaveLength(4), { timeout: 10_000 });
    runner.request({ seed: 9, items: items(2) });
    expect(runner.busy.value).toBe(false);
    expect(runner.results.value).toEqual(expected(9, 2));
  });

  it('shows progress once a run is slow; Stop keeps the last puzzles and says so until the next request', async () => {
    const runner = createPuzzleRunner('sudoku', { debounceMs: 0 });
    runner.adopt({ seed: 1, items: items(1) }, expected(1, 1));
    stall = true;
    runner.request({ seed: 2, items: items(6, 'medium') });
    await vi.waitFor(() => expect(runner.busy.value).toBe(true));
    expect(runner.slow.value).toBe(false);
    await vi.waitFor(() => expect(runner.slow.value).toBe(true), { timeout: 2000 });
    expect(runner.progress.value).toEqual({ done: 0, total: 6 });
    runner.cancel();
    stall = false;
    expect(runner.stopped.value).toBe(true);
    expect(runner.busy.value).toBe(false);
    expect(runner.results.value).toEqual(expected(1, 1));
    runner.request({ seed: 1, items: items(1) });
    expect(runner.stopped.value).toBe(false);
  });

  it('shows a request whose held items would be evicted by the new ones from the full cache', async () => {
    const runner = createPuzzleRunner('sudoku', { debounceMs: 0 });
    const held = expected(1, 1)[0]!;
    // Item (seed 1, puzzle-1) is the oldest of a full cache (120).
    for (let seed = 1; seed <= 120; seed++) runner.adopt({ seed, items: items(1) }, [held]);
    const request = { seed: 1, items: items(2) };
    runner.request(request);
    await vi.waitFor(() => expect(runner.status(request)).toBe('shown'), { timeout: 10_000 });
    expect(runner.results.value).toEqual(expected(1, 2));
  });
});
