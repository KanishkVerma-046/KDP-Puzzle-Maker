import { describe, expect, it, vi } from 'vitest';
import { deriveSeed, generateSudoku } from '@lib/puzzles';
import { sudokuJobItems } from '@lib/tools/sudoku';
import { createPuzzleRunner } from './puzzle-runner';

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

  it('keeps the last puzzles when a run is stopped, and says so until the next request', async () => {
    const runner = createPuzzleRunner('sudoku', { debounceMs: 0 });
    runner.adopt({ seed: 1, items: items(1) }, expected(1, 1));
    runner.request({ seed: 2, items: items(6, 'medium') });
    await vi.waitFor(() => expect(runner.busy.value).toBe(true));
    runner.cancel();
    expect(runner.stopped.value).toBe(true);
    expect(runner.busy.value).toBe(false);
    expect(runner.results.value).toEqual(expected(1, 1));
    runner.request({ seed: 1, items: items(1) });
    expect(runner.stopped.value).toBe(false);
  });
});
