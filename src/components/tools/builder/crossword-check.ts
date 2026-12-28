import { signal, type ReadonlySignal } from '@preact/signals';
import { crosswordKey, crosswordSections, type CrosswordLookup } from '@lib/book/crossword';
import type { BookSpec } from '@lib/book/spec';
import type { CrosswordResult } from '@lib/puzzles';
import { createPuzzleClient, type PuzzleClient } from '@lib/workers/client';
import type { JobItem } from '@lib/workers/protocol';

/*
 * Makes a book's crosswords in the puzzle worker after each change (R31): their pages are
 * laid out from their grids, so the layout needs them to say what fits and which words found
 * no crossing. Each puzzle is the export's own item, made once and remembered; a new title
 * or clue makes nothing. Books without crosswords make nothing here.
 */

export interface CrosswordCheckOptions {
  /** New puzzles arrived: lay the book out again. */
  onDone: () => void;
  /** Default: the puzzle worker. */
  createClient?: () => PuzzleClient;
}

export function createCrosswordCheck({ onDone, createClient = createPuzzleClient }: CrosswordCheckOptions) {
  const checking = signal(false);
  const cache = new Map<string, CrosswordResult>();
  const failed = new Set<string>();
  let client: PuzzleClient | null = null;
  let running: { keys: Set<string>; controller: AbortController } | null = null;
  let jobs = 0;
  let waiters: (() => void)[] = [];

  const lookup: CrosswordLookup = (key) => cache.get(key);

  const settle = () => {
    checking.value = false;
    const done = waiters;
    waiters = [];
    for (const resolve of done) resolve();
  };

  function run(bookSeed: number, todo: Map<string, JobItem>): void {
    client ??= createClient();
    const keys = [...todo.keys()];
    const job = { keys: new Set(keys), controller: new AbortController() };
    running = job;
    client
      .run(
        { jobId: `crosswords-${++jobs}`, bookSeed, items: [...todo.values()], onItemError: 'continue' },
        {
          signal: job.controller.signal,
          onItem: (item) => item.kind === 'crossword' && cache.set(keys[item.index]!, item.result),
          onItemError: (error) => failed.add(keys[error.index]!),
        },
      )
      .catch((error: unknown) => {
        // The export reports the same trouble itself; these aren't tried again.
        if (job.controller.signal.aborted) return;
        console.warn('[book] the crosswords couldn’t be checked:', error);
        for (const key of keys) if (!cache.has(key)) failed.add(key);
      })
      .finally(() => {
        if (running !== job) return;
        running = null;
        settle();
        onDone();
      });
  }

  /** Makes whatever crosswords of this book are still missing. */
  function update(spec: BookSpec): void {
    const todo = new Map<string, JobItem>();
    for (const items of crosswordSections(spec)) {
      for (const item of items ?? []) {
        const key = crosswordKey(spec.seed, item);
        if (!cache.has(key) && !failed.has(key)) todo.set(key, item);
      }
    }
    // A job under way that makes everything still missing carries on.
    if (running && todo.size > 0 && [...todo.keys()].every((k) => running!.keys.has(k))) return;
    running?.controller.abort();
    running = null;
    if (todo.size === 0) return settle();
    checking.value = true;
    run(spec.seed, todo);
  }

  /** Resolves once nothing is being made. */
  const whenDone = (): Promise<void> => (checking.peek() ? new Promise((resolve) => waiters.push(resolve)) : Promise.resolve());

  return { lookup, checking: checking as ReadonlySignal<boolean>, update, whenDone };
}
