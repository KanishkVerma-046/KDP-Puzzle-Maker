import { batch, computed, signal } from '@preact/signals';
import { createPuzzleClient, type JobItem, type PuzzleClient, type JobKind, type PuzzleResultByKind } from '@lib/workers';
import type { Progress } from '@components/ui/ProgressBar';
import { isAbort } from './errors';

/*
 * One generator's puzzles: requests go through createPuzzleClient (the worker), debounced,
 * and a new request cancels the run still in progress. Only a change to the job itself
 * (words, size, difficulty, seed, …) runs again; layout-only settings never reach here.
 * Finished puzzles are cached by job seed and item: each item seeds itself from the seed
 * and its label, so a request whose items are all cached (fewer puzzles per page, back to
 * an earlier seed) shows at once, and a larger one makes only the missing items.
 */

export interface PuzzleRequest<K extends JobKind> {
  seed: number;
  items: Extract<JobItem<JobKind>, { kind: K }>[];
}

/** Runs longer than this show progress. */
export const SLOW_MS = 300;
/** Cached puzzles kept per runner. */
const CACHE_LIMIT = 120;

/** Where a request stands: `shown` means `results` were made from exactly it. */
export type RequestStatus = 'shown' | 'pending' | 'failed' | 'stopped';

export function createPuzzleRunner<K extends JobKind>(kind: K, { debounceMs = 300 }: { debounceMs?: number } = {}) {
  type Result = PuzzleResultByKind[K];
  /** The latest finished puzzles, one per item (kept while new ones are made or the input is invalid). */
  const results = signal<Result[] | null>(null);
  /** The seed `results` were made from (the job seed, not the items' derived seeds). */
  const resultSeed = signal<number | null>(null);
  const busy = signal(false);
  /** Busy for longer than SLOW_MS: time to show progress. */
  const slow = signal(false);
  /** Items finished in the current run, cached ones included. */
  const progress = signal<Progress | null>(null);
  /** The visitor stopped the last run; cleared by the next request. */
  const stopped = signal(false);
  /** The last run's error (raw; map it with toolError), cleared by the next success. */
  const failure = signal<unknown>(null);

  /** The request `results` were made from, and the one whose run failed. */
  const shownKey = signal('');
  const failedKey = signal('');

  let client: PuzzleClient | null = null;
  let controller: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let slowTimer: ReturnType<typeof setTimeout> | undefined;
  let lastKey = '';
  let runs = 0;
  const cache = new Map<string, Result>();

  const keyOf = (request: PuzzleRequest<K>) => JSON.stringify(request);
  const itemKey = (seed: number, item: JobItem<JobKind>) => JSON.stringify([seed, item]);
  const remember = (key: string, result: Result) => {
    cache.delete(key);
    cache.set(key, result);
    if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  };
  const cached = (request: PuzzleRequest<K>) => request.items.map((item) => cache.get(itemKey(request.seed, item)));

  function settle() {
    busy.value = false;
    slow.value = false;
    progress.value = null;
    clearTimeout(slowTimer);
  }

  // At once: whoever sees the request as shown must see its puzzles with it.
  function show(request: PuzzleRequest<K>, made: Result[]) {
    batch(() => {
      shownKey.value = keyOf(request);
      failedKey.value = '';
      results.value = made;
      resultSeed.value = request.seed;
      failure.value = null;
    });
  }

  async function run(request: PuzzleRequest<K>) {
    controller?.abort();
    const own = new AbortController();
    controller = own;
    client ??= createPuzzleClient();
    const have = cached(request);
    const missing = request.items.filter((_, i) => !have[i]);
    const done = request.items.length - missing.length;
    busy.value = true;
    progress.value = { done, total: request.items.length };
    clearTimeout(slowTimer);
    slowTimer = setTimeout(() => {
      if (own === controller) slow.value = true;
    }, SLOW_MS);
    try {
      // The client is typed for the book's kinds; the worker takes every kind (run-job).
      const made = await client.run(
        { jobId: `${kind}-${++runs}`, bookSeed: request.seed, items: missing as unknown as JobItem[] },
        { signal: own.signal, onProgress: (p) => own === controller && (progress.value = { done: done + p.done, total: request.items.length }) },
      );
      if (own !== controller) return;
      // From what was held and what was made: remembering the new ones can evict held ones from a full cache.
      let next = 0;
      const all = have.map((held) => {
        if (held) return held;
        const item = made[next++];
        return item?.type === 'item' ? (item.result as unknown as Result) : undefined;
      });
      all.forEach((result, i) => result && remember(itemKey(request.seed, request.items[i]!), result));
      if (all.every(Boolean)) show(request, all as Result[]);
    } catch (error) {
      if (own !== controller || isAbort(error)) return;
      failure.value = error;
      failedKey.value = keyOf(request);
    } finally {
      if (own === controller) settle();
    }
  }

  return {
    results,
    /** The first puzzle (single-puzzle makers). */
    result: computed(() => results.value?.[0] ?? null),
    resultSeed,
    busy,
    slow,
    progress,
    stopped,
    failure,
    status(request: PuzzleRequest<K>): RequestStatus {
      const key = keyOf(request);
      if (key === shownKey.value) return 'shown';
      if (key === failedKey.value) return 'failed';
      return stopped.value ? 'stopped' : 'pending';
    },
    /** Puzzles made elsewhere (the page's build-time sample) for this request: nothing runs until it changes. */
    adopt(request: PuzzleRequest<K>, made: Result[]) {
      lastKey = keyOf(request);
      request.items.forEach((item, i) => made[i] && remember(itemKey(request.seed, item), made[i]));
      show(request, made);
    },
    /** Runs the request after the debounce (at once with `now`, or when every item is cached), unless it is the one already made. */
    request(request: PuzzleRequest<K>, { now = false }: { now?: boolean } = {}) {
      const key = keyOf(request);
      if (key === lastKey) return;
      lastKey = key;
      if (key === failedKey.peek()) failedKey.value = '';
      stopped.value = false;
      clearTimeout(timer);
      const have = cached(request);
      if (have.every(Boolean)) {
        controller?.abort();
        controller = null;
        settle();
        show(request, have as Result[]);
        return;
      }
      timer = setTimeout(() => void run(request), now ? 0 : debounceMs);
    },
    /** Stops any pending or running request (invalid input): the last puzzles stay. */
    hold() {
      clearTimeout(timer);
      controller?.abort();
      controller = null;
      settle();
      lastKey = '';
    },
    /** The visitor's Cancel: like hold, and says so until the next request. */
    cancel() {
      if (!busy.value) return;
      this.hold();
      stopped.value = true;
    },
  };
}

export type PuzzleRunner<K extends JobKind> = ReturnType<typeof createPuzzleRunner<K>>;
