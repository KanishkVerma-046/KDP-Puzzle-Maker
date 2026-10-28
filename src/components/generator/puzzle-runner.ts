import { signal } from '@preact/signals';
import { createPuzzleClient, type JobItem, type PuzzleClient, type PuzzleKind, type PuzzleResultByKind } from '@lib/workers';
import { isAbort } from './errors';

/*
 * One generator’s puzzle: requests go through createPuzzleClient (the worker), debounced,
 * and a new request cancels the run still in progress. Only a change to the job itself
 * (words, size, seed, …) runs again; layout-only settings never reach here.
 */

export interface PuzzleRequest<K extends PuzzleKind> {
  seed: number;
  item: Extract<JobItem, { kind: K }>;
}

export function createPuzzleRunner<K extends PuzzleKind>(kind: K, { debounceMs = 300 }: { debounceMs?: number } = {}) {
  /** The latest finished puzzle (kept while a new one is made or the input is invalid). */
  const result = signal<PuzzleResultByKind[K] | null>(null);
  /** The seed `result` was made from (the job seed, not the item’s derived seed). */
  const resultSeed = signal<number | null>(null);
  const busy = signal(false);
  /** The last run’s error (raw; map it with toolError), cleared by the next success. */
  const failure = signal<unknown>(null);

  let client: PuzzleClient | null = null;
  let controller: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastKey = '';
  let runs = 0;

  const keyOf = (request: PuzzleRequest<K>) => JSON.stringify(request);

  async function run(request: PuzzleRequest<K>) {
    controller?.abort();
    const own = new AbortController();
    controller = own;
    client ??= createPuzzleClient();
    busy.value = true;
    try {
      const [item] = await client.run({ jobId: `${kind}-${++runs}`, bookSeed: request.seed, items: [request.item] }, { signal: own.signal });
      if (own !== controller) return;
      if (item?.type === 'item') {
        result.value = item.result as PuzzleResultByKind[K];
        resultSeed.value = request.seed;
        failure.value = null;
      }
    } catch (error) {
      if (own !== controller || isAbort(error)) return;
      failure.value = error;
    } finally {
      if (own === controller) busy.value = false;
    }
  }

  return {
    result,
    resultSeed,
    busy,
    failure,
    /** A puzzle made elsewhere (the page’s build-time sample) for this request: nothing runs until it changes. */
    adopt(request: PuzzleRequest<K>, made: PuzzleResultByKind[K]) {
      lastKey = keyOf(request);
      result.value = made;
      resultSeed.value = request.seed;
    },
    /** Runs the request after the debounce (at once with `now`), unless it is the one already made. */
    request(request: PuzzleRequest<K>, { now = false }: { now?: boolean } = {}) {
      const key = keyOf(request);
      if (key === lastKey) return;
      lastKey = key;
      clearTimeout(timer);
      timer = setTimeout(() => void run(request), now ? 0 : debounceMs);
    },
    /** Stops any pending or running request (invalid input): the last puzzle stays. */
    hold() {
      clearTimeout(timer);
      controller?.abort();
      controller = null;
      busy.value = false;
      lastKey = '';
    },
  };
}

export type PuzzleRunner<K extends PuzzleKind> = ReturnType<typeof createPuzzleRunner<K>>;
