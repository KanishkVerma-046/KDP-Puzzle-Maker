import { describe, expect, it } from 'vitest';
import { bookPreset } from '@lib/book/presets';
import { layoutBook } from '@lib/book/layout';
import { planJobs } from '@lib/book/jobs';
import { deriveSeed, generateWordSearch, WordSearchFillError } from '@lib/puzzles';
import { loadWordLists } from '@lib/wordlists/catalog';
import type { Job, JobEvent, JobItem } from './protocol';
import { runJob } from './run-job';
import {
  badMazeItem,
  bookJob,
  direct,
  mazeItem,
  mixedJob,
  ofType,
  sudokuItem,
  wordSearchItem,
  WORDS,
} from './__tests__/fixtures';

async function collect(job: Job, isCancelled = () => false, now?: () => number): Promise<JobEvent[]> {
  const events: JobEvent[] = [];
  await runJob(job, (e) => events.push(e), isCancelled, now ? { now } : {});
  return events;
}

const types = (events: JobEvent[]) => events.map((e) => e.type);

describe('runJob', () => {
  it('emits each item in order, matching a direct engine call with the derived seed', async () => {
    const job = mixedJob();
    const events = await collect(job);
    const items = ofType(events, 'item');

    expect(items.map((e) => e.index)).toEqual([0, 1, 2]);
    expect(items.map((e) => e.label)).toEqual(['ws-1', 'sudoku-1', 'maze-1']);
    expect(items.map((e) => e.kind)).toEqual(['wordsearch', 'sudoku', 'maze']);
    items.forEach((e, i) => {
      const item = job.items[i] as JobItem;
      expect(e.seed).toBe(deriveSeed(job.bookSeed, item.label));
      expect(e.result).toEqual(direct(item, job.bookSeed));
    });
    expect(events.at(-1)).toEqual({ type: 'complete', total: 3, failed: 0 });
  });

  it('gives identical output for the same job twice', async () => {
    const now = () => 0;
    expect(await collect(mixedJob(), undefined, now)).toEqual(await collect(mixedJob(), undefined, now));
  });

  it('reports progress at the start, about every 50 ms, and at the end', async () => {
    const job = mixedJob({ items: Array.from({ length: 10 }, (_, i) => mazeItem(`m-${i}`, 4, 4)) });
    let t = 0;
    const events: JobEvent[] = [];
    // Each item takes 20 ms on this clock.
    await runJob(
      job,
      (e) => {
        events.push(e);
        if (e.type === 'item') t += 20;
      },
      () => false,
      { now: () => t },
    );
    const progress = ofType(events, 'progress');
    expect(progress.map((p) => p.done)).toEqual([0, 3, 6, 9, 10]);
    expect(progress.every((p) => p.total === 10)).toBe(true);
  });

  it('progress counts include failed items and end at the total', async () => {
    const job = mixedJob({
      items: [mazeItem('a'), badMazeItem('b'), mazeItem('c')],
      onItemError: 'continue',
    });
    const progress = ofType(await collect(job), 'progress');
    expect(progress.at(-1)).toEqual({ type: 'progress', done: 3, total: 3 });
  });

  it('stops before the next item once cancelled and emits cancelled', async () => {
    const job = mixedJob({ items: Array.from({ length: 5 }, (_, i) => mazeItem(`m-${i}`)) });
    let itemsSeen = 0;
    const events: JobEvent[] = [];
    await runJob(
      job,
      (e) => {
        events.push(e);
        if (e.type === 'item') itemsSeen++;
      },
      () => itemsSeen >= 2,
    );
    expect(ofType(events, 'item').map((e) => e.index)).toEqual([0, 1]);
    expect(events.at(-1)).toEqual({ type: 'cancelled', done: 2, total: 5 });
    expect(types(events)).not.toContain('complete');
  });

  it('emits cancelled without making anything when cancelled before the start', async () => {
    const events = await collect(mixedJob(), () => true);
    expect(types(events)).toEqual(['cancelled']);
  });

  it("onItemError 'abort' (the default) stops at the first failure, naming index and label", async () => {
    const job = mixedJob({ items: [mazeItem('a'), badMazeItem('broken maze'), mazeItem('c'), badMazeItem('d')] });
    const events = await collect(job);

    expect(types(events).filter((t) => t !== 'progress')).toEqual(['item', 'item-error', 'fatal']);
    const [error] = ofType(events, 'item-error');
    expect(error).toMatchObject({ index: 1, label: 'broken maze', kind: 'maze', code: 'engine' });
    expect(error?.seed).toBe(deriveSeed(job.bookSeed, 'broken maze'));
    expect(error?.message).toMatch(/cols/i);

    const fatal = events.at(-1);
    expect(fatal).toMatchObject({ type: 'fatal', code: 'item-failed', index: 1, label: 'broken maze' });
    expect(fatal?.type === 'fatal' && fatal.message).toMatch(/item 2 .*"broken maze"/i);
  });

  it("onItemError 'continue' finishes the job and reports every failure", async () => {
    const job = mixedJob({
      items: [badMazeItem('a'), mazeItem('b'), badMazeItem('c'), sudokuItem('d')],
      onItemError: 'continue',
    });
    const events = await collect(job);
    expect(ofType(events, 'item-error').map((e) => [e.index, e.label])).toEqual([[0, 'a'], [2, 'c']]);
    expect(ofType(events, 'item').map((e) => e.index)).toEqual([1, 3]);
    expect(events.at(-1)).toEqual({ type: 'complete', total: 4, failed: 2 });
  });

  it('makes a word search again from a derived seed when its filler cannot be cleaned', async () => {
    // Puzzle 24 of the large-print preset: its first seed's filler keeps spelling a blocked word.
    const wordLists = Object.fromEntries(loadWordLists().map((l) => [l.id, { title: l.title, words: l.words }]));
    const plan = planJobs(layoutBook(bookPreset('large-print-word-search')!.spec, { wordLists }), { wordLists });
    const item = plan.items.find((i) => i.label === 's1-p24')!;
    expect(item.kind).toBe('wordsearch');
    const seed = deriveSeed(plan.bookSeed, item.label);
    expect(() => generateWordSearch({ ...(item.options as Parameters<typeof generateWordSearch>[0]), seed })).toThrow(WordSearchFillError);

    const events = await collect(mixedJob({ bookSeed: plan.bookSeed, items: [item] }));
    const [made] = ofType(events, 'item');
    expect(made?.seed).not.toBe(seed);
    expect(Array.from({ length: 30 }, (_, n) => deriveSeed(seed, `repeat-${n + 1}`))).toContain(made?.seed);
    expect(made?.result).toEqual(generateWordSearch({ ...(item.options as Parameters<typeof generateWordSearch>[0]), seed: made!.seed }));
    expect(events.at(-1)).toEqual({ type: 'complete', total: 1, failed: 0 });
  });

  it('gives a word search whose filler never comes clean the filler code', async () => {
    // Eight rows of eight, every pair of these letters blocked: any two neighbouring rows spell one.
    const letters = 'ABCDEFGH';
    const pairs = [...letters].flatMap((a) => [...letters].filter((b) => b !== a).map((b) => a + b));
    const options: Omit<Parameters<typeof generateWordSearch>[0], 'seed'> = { words: [...letters].map((l) => l.repeat(8)), size: 8, directions: ['E'], blocklist: { gridOnly: pairs } };
    const item: JobItem = { kind: 'wordsearch', label: 'hopeless', options };
    expect(() => generateWordSearch({ ...options, seed: 1 })).toThrow(WordSearchFillError);

    const aborted = await collect(mixedJob({ items: [item] }));
    expect(ofType(aborted, 'item-error')[0]).toMatchObject({ code: 'filler', seed: deriveSeed(mixedJob().bookSeed, 'hopeless') });
    expect(aborted.at(-1)).toMatchObject({ type: 'fatal', code: 'filler', index: 0, label: 'hopeless' });

    const kept = await collect(mixedJob({ items: [item], onItemError: 'continue' }));
    expect(ofType(kept, 'item-error')[0]?.code).toBe('filler');
    expect(kept.at(-1)).toEqual({ type: 'complete', total: 1, failed: 1 });
  });

  it('does not retry a word search that fails for any other reason', async () => {
    const item: JobItem = { kind: 'wordsearch', label: 'too long', options: { words: [...WORDS.slice(0, 5), 'ABCDEFGHIJKLMNOP'], size: 8, directions: ['E', 'S'] } };
    const events = await collect(mixedJob({ items: [item] }));
    const [error] = ofType(events, 'item-error');
    expect(error?.seed).toBe(deriveSeed(mixedJob().bookSeed, 'too long'));
    expect(error?.message).toMatch(/too long/);
    expect(error?.code).toBe('engine');
  });

  it('rejects an unknown kind before making anything', async () => {
    const job = mixedJob();
    job.items.push({ kind: 'cryptogram', label: 'cw', options: {} } as unknown as JobItem);
    const events = await collect(job);
    expect(types(events)).toEqual(['fatal']);
    expect(events[0]).toMatchObject({ code: 'bad-job', index: 3, label: 'cw' });
    expect(events[0]?.type === 'fatal' && events[0].message).toMatch(
      /unknown kind "cryptogram".*wordsearch, sudoku, maze/i,
    );
  });

  it('rejects duplicate labels, since they would give identical puzzles', async () => {
    const events = await collect(mixedJob({ items: [mazeItem('same'), wordSearchItem('same')] }));
    expect(types(events)).toEqual(['fatal']);
    expect(events[0]).toMatchObject({ code: 'bad-job', index: 1, label: 'same' });
    expect(events[0]?.type === 'fatal' && events[0].message).toMatch(/duplicate label "same"/i);
  });

  it.each([
    ['a fractional book seed', { bookSeed: 1.5 }, /seed/i],
    ['an empty label', { items: [mazeItem('')] }, /label/i],
    ['a bad onItemError', { onItemError: 'skip' as never }, /onItemError/],
    ['missing items', { items: undefined as never }, /items/],
  ])('rejects %s', async (_name, overrides, pattern) => {
    const events = await collect(mixedJob(overrides));
    expect(types(events)).toEqual(['fatal']);
    expect(events[0]).toMatchObject({ code: 'bad-job' });
    expect(events[0]?.type === 'fatal' && events[0].message).toMatch(pattern);
  });

  it('completes an empty job', async () => {
    expect(await collect(mixedJob({ items: [] }))).toEqual([
      { type: 'progress', done: 0, total: 0 },
      { type: 'complete', total: 0, failed: 0 },
    ]);
  });

  it('runs a mixed 120-item book (50 word searches, 50 sudoku, 20 mazes)', { timeout: 120_000 }, async () => {
    const job = bookJob();
    const start = performance.now();
    const events = await collect(job);
    const ms = performance.now() - start;
    console.log(`120-item mixed job: ${ms.toFixed(0)} ms (${(ms / 120).toFixed(1)} ms per item)`);

    const items = ofType(events, 'item');
    expect(items).toHaveLength(120);
    expect(events.at(-1)).toEqual({ type: 'complete', total: 120, failed: 0 });
    // Spot-check against direct engine calls, one per kind.
    for (const index of [0, 50, 119]) {
      expect(items[index]?.result).toEqual(direct(job.items[index] as JobItem, job.bookSeed));
    }
  });

  describe('no repeated sudoku in a job (T20b)', () => {
    const small = (n: number, options: Partial<Extract<JobItem, { kind: 'sudoku' }>['options']> = {}): Job => ({
      jobId: 'small',
      bookSeed: 5,
      items: Array.from({ length: n }, (_, i) => ({ kind: 'sudoku', label: `p${i + 1}`, options: { size: 4, difficulty: 'easy', ...options } })),
    });
    const sudokus = (events: JobEvent[]) => ofType(events, 'item').map((e) => (e.kind === 'sudoku' ? e.result : null)!);

    it('makes 60 random 4 × 4 puzzles with 60 different solutions, remaking repeats from derived seeds', async () => {
      // A fixed clock: progress events are throttled by time, so the two runs could differ.
      const now = () => 0;
      const events = await collect(small(60), undefined, now);
      const made = sudokus(events);
      expect(made).toHaveLength(60);
      expect(new Set(made.map((r) => r.puzzle.join(''))).size).toBe(60);
      expect(new Set(made.map((r) => r.solution.join(''))).size).toBe(60);
      const items = ofType(events, 'item');
      // Some items were remade: their seed is derived from the label's seed.
      const remade = items.filter((e) => e.seed !== deriveSeed(5, e.label));
      expect(remade.length).toBeGreaterThan(0);
      for (const e of remade) {
        const base = deriveSeed(5, e.label);
        expect(Array.from({ length: 30 }, (_, k) => deriveSeed(base, `repeat-${k + 1}`))).toContain(e.seed);
      }
      expect(await collect(small(60), undefined, now)).toEqual(events);
    });

    it('never repeats a puzzle on one deck grid, keeping the grid', async () => {
      const job = small(20, { deck: { seed: 'one', index: 0 } });
      const made = sudokus(await collect(job));
      expect(new Set(made.map((r) => r.puzzle.join(''))).size).toBe(20);
      expect(new Set(made.map((r) => r.solution.join(''))).size).toBe(1);
    });

    it('leaves 9 × 9 items exactly as the engine makes them', async () => {
      const job = bookJob();
      const events = await collect(job);
      for (const e of ofType(events, 'item')) expect(e.seed).toBe(deriveSeed(job.bookSeed, e.label));
    });
  });
});
