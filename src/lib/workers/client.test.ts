import { describe, expect, it } from 'vitest';
import { createPuzzleClient, PuzzleJobError, type JobResult } from './client';
import type { JobItem, PuzzleItem } from './protocol';
import { FakeWorker } from './__tests__/fake-worker';
import { badMazeItem, direct, mazeItem, mixedJob } from './__tests__/fixtures';

function fakeClient(make: () => FakeWorker = () => new FakeWorker()) {
  const workers: FakeWorker[] = [];
  const client = createPuzzleClient({
    createWorker: () => {
      const w = make();
      workers.push(w);
      return w;
    },
  });
  return { client, workers };
}

const longJob = (jobId = 'long') =>
  mixedJob({ jobId, items: Array.from({ length: 30 }, (_, i) => mazeItem(`m-${i}`, 20, 20)) });

function expectMatchesEngines(results: JobResult[], job = mixedJob()) {
  expect(results.map((r) => r.type)).toEqual(job.items.map(() => 'item'));
  results.forEach((r, i) => {
    expect((r as PuzzleItem).result).toEqual(direct(job.items[i] as JobItem, job.bookSeed));
  });
}

describe('createPuzzleClient (worker)', () => {
  it('starts the worker lazily and resolves results in item order', async () => {
    const { client, workers } = fakeClient();
    expect(workers).toHaveLength(0);

    const progress: [number, number][] = [];
    const items: number[] = [];
    const results = await client.run(mixedJob(), {
      onProgress: (p) => progress.push([p.done, p.total]),
      onItem: (item) => items.push(item.index),
    });

    expect(workers).toHaveLength(1);
    expectMatchesEngines(results);
    expect(items).toEqual([0, 1, 2]);
    expect(progress.at(0)).toEqual([0, 3]);
    expect(progress.at(-1)).toEqual([3, 3]);
  });

  it('reuses the worker for the next job', async () => {
    const { client, workers } = fakeClient();
    await client.run(mixedJob());
    await client.run(mixedJob({ jobId: 'job-2' }));
    expect(workers).toHaveLength(1);
  });

  it('on abort rejects at once, sends cancel, terminates the worker; the next run uses a fresh one', async () => {
    const { client, workers } = fakeClient();
    const controller = new AbortController();
    const run = client.run(longJob(), {
      signal: controller.signal,
      onItem: (item) => {
        if (item.index === 0) controller.abort();
      },
    });
    await expect(run).rejects.toMatchObject({ name: 'AbortError' });
    expect(workers[0]?.terminated).toBe(true);
    expect(workers[0]?.received.map((m) => m.type)).toEqual(['run', 'cancel']);

    expectMatchesEngines(await client.run(mixedJob()));
    expect(workers).toHaveLength(2);
  });

  it('rejects an already-aborted signal without starting a worker', async () => {
    const { client, workers } = fakeClient();
    await expect(client.run(mixedJob(), { signal: AbortSignal.abort() })).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(workers).toHaveLength(0);
  });

  it('turns a worker error into a rejection and replaces the worker', async () => {
    const { client, workers } = fakeClient();
    const run = client.run(longJob());
    workers[0]?.crash('out of memory');
    await expect(run).rejects.toThrow(/puzzle worker crashed.*out of memory/i);
    expect(workers[0]?.terminated).toBe(true);

    expectMatchesEngines(await client.run(mixedJob()));
    expect(workers).toHaveLength(2);
  });

  it('turns a messageerror into a rejection', async () => {
    const { client, workers } = fakeClient();
    const run = client.run(longJob());
    workers[0]?.garble();
    await expect(run).rejects.toThrow(/could not be read/i);
  });

  it('rejects events from a worker with another protocol version', async () => {
    const { client } = fakeClient(() => new FakeWorker((e) => ({ ...e, protocolVersion: 99 })));
    await expect(client.run(mixedJob())).rejects.toThrow(/protocol version 99/);
  });

  it('rejects a second run while one is going, and the first still finishes', async () => {
    const { client } = fakeClient();
    const first = client.run(mixedJob());
    await expect(client.run(mixedJob({ jobId: 'job-2' }))).rejects.toThrow(/still running/i);
    expectMatchesEngines(await first);
  });

  it('rejects with a PuzzleJobError naming the failed item', async () => {
    const { client } = fakeClient();
    const job = mixedJob({ items: [mazeItem('a'), badMazeItem('broken')] });
    const error = await client.run(job).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PuzzleJobError);
    expect(error).toMatchObject({ code: 'item-failed', index: 1, label: 'broken' });
  });

  it("with onItemError 'continue' resolves with the failures in place", async () => {
    const { client } = fakeClient();
    const failures: string[] = [];
    const results = await client.run(
      mixedJob({ items: [mazeItem('a'), badMazeItem('b'), mazeItem('c')], onItemError: 'continue' }),
      { onItemError: (e) => failures.push(e.label) },
    );
    expect(results.map((r) => r.type)).toEqual(['item', 'item-error', 'item']);
    expect(failures).toEqual(['b']);
  });

  it('rejects a job without a jobId before sending it', async () => {
    const { client, workers } = fakeClient();
    await expect(client.run(mixedJob({ jobId: '' }))).rejects.toMatchObject({ code: 'bad-job' });
    expect(workers).toHaveLength(0);
  });

  it('falls back to the main thread when the worker cannot be created', async () => {
    const client = createPuzzleClient({
      createWorker: () => {
        throw new Error('blocked by CSP');
      },
    });
    expectMatchesEngines(await client.run(mixedJob()));
  });

  it('dispose() terminates the worker and rejects the running job', async () => {
    const { client, workers } = fakeClient();
    const run = client.run(longJob());
    client.dispose();
    await expect(run).rejects.toThrow(/disposed/i);
    expect(workers[0]?.terminated).toBe(true);
    await expect(client.run(mixedJob())).rejects.toThrow(/disposed/i);
  });
});

describe('createPuzzleClient (main-thread fallback)', () => {
  it('is used when Worker is not available, and matches the engines', async () => {
    expect(typeof Worker).toBe('undefined'); // Node test environment
    const client = createPuzzleClient();
    const progress: number[] = [];
    const results = await client.run(mixedJob(), { onProgress: (p) => progress.push(p.done) });
    expectMatchesEngines(results);
    expect(progress.at(-1)).toBe(3);
  });

  it('can be forced with createWorker: null', async () => {
    expectMatchesEngines(await createPuzzleClient({ createWorker: null }).run(mixedJob()));
  });

  it('stops between items on abort, and the next run works', async () => {
    const client = createPuzzleClient({ createWorker: null });
    const controller = new AbortController();
    const seen: number[] = [];
    const run = client.run(longJob(), {
      signal: controller.signal,
      onItem: (item) => {
        seen.push(item.index);
        if (item.index === 1) controller.abort();
      },
    });
    await expect(run).rejects.toMatchObject({ name: 'AbortError' });
    // Let the abandoned loop notice the cancel; no further items reach the caller.
    await new Promise((r) => setTimeout(r, 20));
    expect(seen).toEqual([0, 1]);

    expectMatchesEngines(await client.run(mixedJob()));
  });

  it('rejects a concurrent run', async () => {
    const client = createPuzzleClient({ createWorker: null });
    const first = client.run(mixedJob());
    await expect(client.run(mixedJob({ jobId: 'job-2' }))).rejects.toThrow(/still running/i);
    expectMatchesEngines(await first);
  });
});
