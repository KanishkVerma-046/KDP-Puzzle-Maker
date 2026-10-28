/**
 * The page side of the PDF worker. `prefetch()` starts the worker (downloading the PDF
 * code) without waiting for it; `exportPrintable()` makes a PDF there, starting it if
 * needed. `status` says whether the code has loaded, so the UI can show progress when a
 * visitor clicks before it has. Without Worker, the same host runs on the main thread.
 */
import type { PdfHost } from './pdf-host';
import { PDF_PROTOCOL_VERSION, type PdfErrorCode, type PdfEvent, type PrintableRequest } from './pdf-protocol';

/** The part of `Worker` the client uses (a fake in tests). */
export interface PdfWorkerLike {
  postMessage(message: unknown): void;
  terminate(): void;
  addEventListener(type: 'message' | 'messageerror' | 'error', listener: (event: { data?: unknown; message?: string }) => void): void;
}

/** idle: nothing loaded yet; loading: the PDF code is downloading; ready: it has loaded. */
export type PdfStatus = 'idle' | 'loading' | 'ready';

export class PdfExportError extends Error {
  readonly code: PdfErrorCode | 'crashed';

  constructor(code: PdfErrorCode | 'crashed', message: string) {
    super(message);
    this.name = 'PdfExportError';
    this.code = code;
  }
}

export interface PdfClient {
  readonly status: PdfStatus;
  /** Called on every status change; returns an unsubscribe function. */
  subscribe(listener: (status: PdfStatus) => void): () => void;
  /** Starts loading the PDF code in the background. Safe to call often. */
  prefetch(): void;
  /** The PDF's bytes; rejects with PdfExportError, or the signal's reason when aborted. */
  exportPrintable(printable: PrintableRequest, options?: { signal?: AbortSignal }): Promise<Uint8Array>;
  dispose(): void;
}

export interface PdfClientOptions {
  /** Makes the worker. Default: the bundled PDF worker, or the main thread without Worker. `null` forces the main thread. */
  createWorker?: (() => PdfWorkerLike) | null;
  /** The main-thread host (tests pass one with local fonts). Default: pdf-host with fetched fonts. */
  createHost?: (post: (event: PdfEvent) => void) => Promise<PdfHost>;
}

function defaultWorker(): PdfWorkerLike {
  // Vite bundles the worker only when `new URL(...)` sits directly inside `new Worker(...)`.
  return new Worker(new URL('./pdf.worker.ts', import.meta.url), { type: 'module' });
}

async function defaultHost(post: (event: PdfEvent) => void): Promise<PdfHost> {
  const [{ createPdfHost }, { fetchFonts }] = await Promise.all([import('./pdf-host'), import('./pdf-fonts')]);
  return createPdfHost(post, fetchFonts);
}

interface Pending {
  resolve: (bytes: Uint8Array) => void;
  reject: (error: unknown) => void;
}

export function createPdfClient(options: PdfClientOptions = {}): PdfClient {
  const factory = options.createWorker !== undefined ? options.createWorker : typeof Worker === 'function' ? defaultWorker : null;
  const createHost = options.createHost ?? defaultHost;
  let status: PdfStatus = 'idle';
  const listeners = new Set<(s: PdfStatus) => void>();
  const pending = new Map<string, Pending>();
  let next = 0;
  let worker: PdfWorkerLike | null = null;
  let host: Promise<PdfHost> | null = null;
  let useMainThread = factory === null;

  const setStatus = (s: PdfStatus) => {
    if (s === status) return;
    status = s;
    for (const l of listeners) l(s);
  };

  const onEvent = (data: unknown) => {
    const e = data as Partial<PdfEvent> | null;
    if (e?.protocolVersion !== PDF_PROTOCOL_VERSION) {
      crash(`The PDF worker speaks protocol version ${String(e?.protocolVersion)}, but this page speaks version ${PDF_PROTOCOL_VERSION}. Reload the page.`, 'protocol');
      return;
    }
    if (e.type === 'ready') return setStatus('ready');
    const job = pending.get((e as { id: string }).id);
    if (!job) return;
    pending.delete((e as { id: string }).id);
    if (e.type === 'done') job.resolve(new Uint8Array(e.bytes!));
    else if (e.type === 'error') job.reject(new PdfExportError(e.code!, e.message!));
  };

  function crash(message: string, code: PdfErrorCode | 'crashed' = 'crashed') {
    worker?.terminate();
    worker = null;
    setStatus('idle');
    for (const job of pending.values()) job.reject(new PdfExportError(code, message));
    pending.clear();
  }

  const start = () => {
    if (useMainThread) {
      if (!host) {
        setStatus('loading');
        host = createHost(onEvent).then((h) => {
          setStatus('ready');
          return h;
        });
        host.catch(() => {
          host = null;
          setStatus('idle');
        });
      }
      return;
    }
    if (worker) return;
    try {
      const w = factory!();
      worker = w;
      setStatus('loading');
      w.addEventListener('message', (e) => {
        if (w === worker) onEvent(e.data);
      });
      w.addEventListener('error', (e) => {
        if (w === worker) crash(`The PDF worker crashed: ${e.message ?? 'unknown error'}.`);
      });
      w.addEventListener('messageerror', () => {
        if (w === worker) crash('A message from the PDF worker could not be read.');
      });
    } catch {
      // Worker blocked or unsupported here: use the main thread from now on.
      worker = null;
      useMainThread = true;
      start();
    }
  };

  return {
    get status() {
      return status;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    prefetch: start,
    exportPrintable(printable, { signal } = {}) {
      if (signal?.aborted) return Promise.reject(signal.reason);
      start();
      const id = `pdf-${++next}`;
      return new Promise<Uint8Array>((resolve, reject) => {
        const onAbort = () => {
          pending.delete(id);
          reject(signal!.reason);
        };
        signal?.addEventListener('abort', onAbort, { once: true });
        const done = <T,>(settle: (value: T) => void) => (value: T) => {
          signal?.removeEventListener('abort', onAbort);
          settle(value);
        };
        pending.set(id, { resolve: done(resolve), reject: done(reject) });
        const request = { type: 'export', protocolVersion: PDF_PROTOCOL_VERSION, id, printable };
        if (worker) {
          try {
            worker.postMessage(request);
          } catch (error) {
            pending.delete(id);
            reject(error);
          }
        } else {
          host!.then((h) => h.handle(request)).catch((error: unknown) => {
            pending.delete(id);
            reject(new PdfExportError('internal', error instanceof Error ? error.message : String(error)));
          });
        }
      });
    },
    dispose() {
      crash('The PDF client was disposed.');
      listeners.clear();
    },
  };
}
