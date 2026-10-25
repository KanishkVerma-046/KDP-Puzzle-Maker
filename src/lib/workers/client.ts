/**
 * The page side: all puzzle generation goes through `createPuzzleClient()`. It runs jobs
 * in the puzzle worker (started lazily), or on the main thread where Worker is missing,
 * reports progress, and cancels through an AbortSignal.
 */
import {
  PROTOCOL_VERSION,
  type ErrorCode,
  type FatalEvent,
  type Job,
  type JobEvent,
  type PuzzleItem,
  type PuzzleItemError,
  type WorkerEvent,
  type WorkerRequest,
} from './protocol';
import { yieldToEventLoop } from './yield';

/** The part of `Worker` the client uses (a fake in tests). */
export interface WorkerLike {
  postMessage(message: WorkerRequest): void;
  terminate(): void;
  addEventListener(
    type: 'message' | 'messageerror' | 'error',
    listener: (event: { data?: unknown; message?: string }) => void,
  ): void;
}

export interface PuzzleClientOptions {
  /**
   * Makes the worker. Default: the bundled puzzle worker, or the main-thread fallback
   * when `Worker` is not available. `null` forces the fallback. If the factory throws,
   * the client falls back to the main thread for good.
   */
  createWorker?: (() => WorkerLike) | null;
}

export interface RunCallbacks {
  onProgress?: (progress: { done: number; total: number }) => void;
  onItem?: (item: PuzzleItem) => void;
  /** Only with `onItemError: 'continue'`; with 'abort' the run rejects instead. */
  onItemError?: (error: PuzzleItemError) => void;
  /** Aborting rejects the run at once with the signal's reason (an AbortError). */
  signal?: AbortSignal;
}

/** One entry per job item, in item order. */
export type JobResult = PuzzleItem | PuzzleItemError;

export interface PuzzleClient {
  /** Runs one job. Rejects if another is still running: one job at a time. */
  run(job: Job, callbacks?: RunCallbacks): Promise<JobResult[]>;
  /** Stops the worker and rejects a running job. The client cannot be used again. */
  dispose(): void;
}

/** A job that ended with a fatal event: bad job, failed item (with 'abort'), protocol error. */
export class PuzzleJobError extends Error {
  readonly code: ErrorCode;
  readonly index?: number;
  readonly label?: string;

  constructor(event: Omit<FatalEvent, 'type'>) {
    super(event.message);
    this.name = 'PuzzleJobError';
    this.code = event.code;
    if (event.index !== undefined) this.index = event.index;
    if (event.label !== undefined) this.label = event.label;
  }
}

/**
 * Runs jobs somewhere: the seam where a worker pool can be added later (items are
 * seeded independently, so they can run in any order on any worker).
 */
interface Runner {
  /** Starts a job; events go to `onEvent` until it ends, a crash to `onCrash`. */
  start(job: Job, onEvent: (event: JobEvent) => void, onCrash: (error: Error) => void): void;
  /** Stops the current job now and drops its later events. */
  stop(jobId: string): void;
  dispose(): void;
}

/** The worker factory threw (Worker blocked or unsupported here). */
class WorkerUnavailable extends Error {}

function defaultWorker(): WorkerLike {
  // Vite bundles the worker only when `new URL(...)` sits directly inside `new Worker(...)`.
  return new Worker(new URL('./puzzle.worker.ts', import.meta.url), { type: 'module' });
}

function workerRunner(createWorker: () => WorkerLike): Runner {
  let worker: WorkerLike | null = null;
  let current: { jobId: string; onEvent: (e: JobEvent) => void; onCrash: (e: Error) => void } | null = null;

  const discard = () => {
    worker?.terminate();
    worker = null;
  };

  const crash = (message: string) => {
    const job = current;
    current = null;
    discard();
    job?.onCrash(new Error(message));
  };

  const connect = (): WorkerLike => {
    const w = createWorker();
    w.addEventListener('message', (e) => {
      if (w !== worker || !current) return;
      const data = e.data as Partial<WorkerEvent> | null;
      if (data?.protocolVersion !== PROTOCOL_VERSION) {
        crash(
          `The puzzle worker speaks protocol version ${String(data?.protocolVersion)}, but this ` +
            `page speaks version ${PROTOCOL_VERSION}. Reload the page.`,
        );
        return;
      }
      if (data.jobId !== current.jobId) return;
      const { protocolVersion: _v, jobId: _id, ...event } = data as WorkerEvent;
      current.onEvent(event as JobEvent);
    });
    w.addEventListener('error', (e) => {
      if (w === worker) crash(`The puzzle worker crashed: ${e.message ?? 'unknown error'}.`);
    });
    w.addEventListener('messageerror', () => {
      if (w === worker) crash('A message from the puzzle worker could not be read.');
    });
    return w;
  };

  return {
    start(job, onEvent, onCrash) {
      if (!worker) {
        try {
          worker = connect();
        } catch (err) {
          throw new WorkerUnavailable(String(err));
        }
      }
      current = { jobId: job.jobId, onEvent, onCrash };
      worker.postMessage({ type: 'run', protocolVersion: PROTOCOL_VERSION, job });
    },
    stop(jobId) {
      // Engines are synchronous, so the cancel message would only be read between
      // items. Terminate as well so cancelling is immediate; the next job starts a
      // fresh worker.
      worker?.postMessage({ type: 'cancel', protocolVersion: PROTOCOL_VERSION, jobId });
      current = null;
      discard();
    },
    dispose() {
      current = null;
      discard();
    },
  };
}

function mainThreadRunner(): Runner {
  let current: { cancelled: boolean } | null = null;
  return {
    start(job, onEvent) {
      const state = { cancelled: false };
      current = state;
      const emit = (e: JobEvent) => {
        if (!state.cancelled) onEvent(e);
      };
      // Loaded on demand, so pages that get a worker don't also download the engines.
      // Also makes run() return before the first puzzle is made.
      void import('./run-job').then(({ runJob }) =>
        runJob(job, emit, () => state.cancelled, { pause: yieldToEventLoop }),
      );
    },
    stop() {
      if (current) current.cancelled = true;
      current = null;
    },
    dispose() {
      this.stop('');
    },
  };
}

const abortReason = (signal: AbortSignal): unknown =>
  signal.reason ?? new DOMException('The puzzle job was cancelled.', 'AbortError');

export function createPuzzleClient(options: PuzzleClientOptions = {}): PuzzleClient {
  const factory =
    options.createWorker !== undefined
      ? options.createWorker
      : typeof Worker === 'function'
        ? defaultWorker
        : null;
  let runner: Runner = factory ? workerRunner(factory) : mainThreadRunner();
  let active: { jobId: string; fail: (error: Error) => void } | null = null;
  let disposed = false;

  return {
    run(job, { onProgress, onItem, onItemError, signal } = {}) {
      if (disposed) return Promise.reject(new Error('This puzzle client was disposed.'));
      if (active) {
        return Promise.reject(
          new Error(`Puzzle job "${active.jobId}" is still running. Wait for it or abort it first.`),
        );
      }
      if (typeof job?.jobId !== 'string' || job.jobId === '') {
        return Promise.reject(new PuzzleJobError({ code: 'bad-job', message: 'A job needs a non-empty jobId.' }));
      }
      if (signal?.aborted) return Promise.reject(abortReason(signal));

      return new Promise<JobResult[]>((resolve, reject) => {
        const results: JobResult[] = [];
        let settled = false;

        const finish = (settle: () => void) => {
          if (settled) return;
          settled = true;
          active = null;
          signal?.removeEventListener('abort', onAbort);
          settle();
        };
        const fail = (error: unknown) => finish(() => reject(error));

        const onAbort = () => {
          runner.stop(job.jobId);
          fail(abortReason(signal as AbortSignal));
        };

        const onEvent = (e: JobEvent) => {
          if (settled) return;
          try {
            switch (e.type) {
              case 'progress':
                onProgress?.({ done: e.done, total: e.total });
                break;
              case 'item':
                results[e.index] = e;
                onItem?.(e);
                break;
              case 'item-error':
                results[e.index] = e;
                onItemError?.(e);
                break;
              case 'complete':
                finish(() => resolve(results));
                break;
              case 'cancelled':
                fail(new DOMException('The puzzle job was cancelled.', 'AbortError'));
                break;
              case 'fatal':
                fail(new PuzzleJobError(e));
                break;
            }
          } catch (err) {
            // A callback threw: stop the job and hand the error to the caller.
            runner.stop(job.jobId);
            fail(err);
          }
        };

        active = { jobId: job.jobId, fail };
        signal?.addEventListener('abort', onAbort, { once: true });
        try {
          runner.start(job, onEvent, fail);
        } catch (err) {
          if (!(err instanceof WorkerUnavailable)) {
            // e.g. a DataCloneError: the job holds something postMessage cannot copy.
            runner.stop(job.jobId);
            fail(err);
            return;
          }
          // The worker could not be created: use the main thread from now on.
          runner.dispose();
          runner = mainThreadRunner();
          runner.start(job, onEvent, fail);
        }
      });
    },

    dispose() {
      disposed = true;
      runner.dispose();
      active?.fail(new Error('This puzzle client was disposed.'));
    },
  };
}
