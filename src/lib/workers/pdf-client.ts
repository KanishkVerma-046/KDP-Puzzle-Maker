/**
 * The page side of the PDF worker. `prefetch()` starts the worker (downloading the PDF
 * code) without waiting for it; `exportPrintable()` and `exportBook()` make a PDF there,
 * starting it if needed. `status` says whether the code has loaded, so the UI can show
 * progress when a visitor clicks before it has. Without Worker, the same host runs on the
 * main thread.
 */
import type { BookExportProgress } from '@lib/book/export';
import type { BookIssue } from '@lib/book/layout';
import type { PreflightReport } from '@lib/book/preflight';
import type { BookPuzzleRef } from '@lib/book/render';
import type { BookWordList, WordLists } from '@lib/book/sections';
import type { SellerFontData } from '@lib/pdf/seller-font';
import type { PdfHost } from './pdf-host';
import { PDF_PROTOCOL_VERSION, type CoverTemplateRequest, type PdfErrorCode, type PdfEvent, type PdfRequest, type PrintableRequest } from './pdf-protocol';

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
  /** A blocked book: the issues that stop it, in plain English. */
  readonly issues?: BookIssue[];
  /** A book puzzle that failed: its item label, seed and where it sits. */
  readonly puzzle?: BookPuzzleRef;

  constructor(code: PdfErrorCode | 'crashed', message: string, { issues, puzzle }: { issues?: BookIssue[]; puzzle?: BookPuzzleRef } = {}) {
    super(message);
    this.name = 'PdfExportError';
    this.code = code;
    if (issues) this.issues = issues;
    if (puzzle) this.puzzle = puzzle;
  }
}

export interface BookExport {
  blob: Blob;
  /** "big-book-of-word-search-6x9.pdf". */
  fileName: string;
  report: PreflightReport;
}

export interface BookExportOptions {
  /** Throttled; `fraction` runs from 0 to 1 over both phases. */
  onProgress?: (progress: BookExportProgress) => void;
  /** Aborting stops the export at once: the worker is terminated and the next export starts a fresh one. */
  signal?: AbortSignal;
  /** ISO creation date (and copyright year), for byte-identical files; default now. */
  creationDate?: string;
  /** The seller's font file, for a spec that names one (R14). */
  font?: { fileName: string; bytes: ArrayBuffer };
}

/** How long reading a font may take before the PDF maker is restarted. */
export const READ_FONT_TIMEOUT_MS = 45_000;

export interface PdfClient {
  readonly status: PdfStatus;
  /** Called on every status change; returns an unsubscribe function. */
  subscribe(listener: (status: PdfStatus) => void): () => void;
  /** Starts loading the PDF code in the background. Safe to call often. */
  prefetch(): void;
  /** The PDF's bytes; rejects with PdfExportError, or the signal's reason when aborted. */
  exportPrintable(printable: PrintableRequest, options?: { signal?: AbortSignal }): Promise<Uint8Array>;
  /**
   * A whole book's interior PDF from its spec: the word lists it uses are loaded here and
   * sent along; generation and drawing run in the worker. Rejects with PdfExportError
   * (`blocked` with `issues`; `engine`, `guard` or `doesnt-fit` with `puzzle`), or the
   * signal's reason when aborted.
   */
  exportBook(spec: unknown, options?: BookExportOptions): Promise<BookExport>;
  /**
   * Reads a seller's font file (R14) in the worker. Rejects with PdfExportError (`fonts`: the
   * font can't be used, the message says why), also when it takes longer than READ_FONT_TIMEOUT_MS.
   */
  readFont(font: { fileName: string; bytes: ArrayBuffer }): Promise<SellerFontData>;
  /** A paperback cover template PDF (T23); rejects with PdfExportError, or the signal's reason when aborted. */
  exportCoverTemplate(template: CoverTemplateRequest, options?: { signal?: AbortSignal }): Promise<Uint8Array>;
  dispose(): void;
}

export interface PdfClientOptions {
  /** Makes the worker. Default: the bundled PDF worker, or the main thread without Worker. `null` forces the main thread. */
  createWorker?: (() => PdfWorkerLike) | null;
  /** The main-thread host (tests pass one with local fonts). Default: pdf-host with fetched fonts. */
  createHost?: (post: (event: PdfEvent) => void) => Promise<PdfHost>;
  /** Loads one theme list; null when there's no such list. Default: the site's lists (`@lib/wordlists/load`), one small chunk each. */
  loadWordList?: (id: string) => Promise<BookWordList | null>;
}

function defaultWorker(): PdfWorkerLike {
  // Vite bundles the worker only when `new URL(...)` sits directly inside `new Worker(...)`.
  return new Worker(new URL('./pdf.worker.ts', import.meta.url), { type: 'module' });
}

async function defaultHost(post: (event: PdfEvent) => void): Promise<PdfHost> {
  const [{ createPdfHost }, { fetchFonts }] = await Promise.all([import('./pdf-host'), import('./pdf-fonts')]);
  return createPdfHost(post, fetchFonts);
}

async function defaultWordList(id: string): Promise<BookWordList | null> {
  const { loadWordList, WORD_LIST_IDS } = await import('@lib/wordlists/load');
  return WORD_LIST_IDS.includes(id) ? loadWordList(id) : null;
}

type Finished = Extract<PdfEvent, { type: 'done' | 'book-done' | 'font-read' }>;

interface Pending {
  resolve: (event: Finished) => void;
  reject: (error: unknown) => void;
  onProgress?: (progress: BookExportProgress) => void;
}

export function createPdfClient(options: PdfClientOptions = {}): PdfClient {
  const factory = options.createWorker !== undefined ? options.createWorker : typeof Worker === 'function' ? defaultWorker : null;
  const createHost = options.createHost ?? defaultHost;
  const loadWordList = options.loadWordList ?? defaultWordList;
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
    const id = (e as { id: string }).id;
    const job = pending.get(id);
    if (!job) return;
    if (e.type === 'progress') return job.onProgress?.(e.progress!);
    pending.delete(id);
    if (e.type === 'done' || e.type === 'book-done' || e.type === 'font-read') job.resolve(e as Finished);
    else if (e.type === 'error') job.reject(new PdfExportError(e.code!, e.message!, { ...(e.issues && { issues: e.issues }), ...(e.puzzle && { puzzle: e.puzzle }) }));
  };

  /** Stops a book export: terminates the worker (the next export starts a fresh one), or tells the main-thread host. */
  function stopBook(id: string) {
    if (worker) {
      crash('The PDF maker was restarted.');
      return;
    }
    const cancel: PdfRequest = { type: 'cancel', protocolVersion: PDF_PROTOCOL_VERSION, id };
    void host?.then((h) => h.handle(cancel));
  }

  /** Sends an export to the worker or the main-thread host; resolves with its done event. */
  function send(request: Extract<PdfRequest, { type: 'export' | 'export-book' | 'export-cover-template' | 'read-font' }>, signal?: AbortSignal, onProgress?: Pending['onProgress']): Promise<Finished> {
    const { id } = request;
    return new Promise<Finished>((resolve, reject) => {
      const onAbort = () => {
        pending.delete(id);
        reject(signal!.reason);
        if (request.type === 'export-book') stopBook(id);
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      const done = <T,>(settle: (value: T) => void) => (value: T) => {
        signal?.removeEventListener('abort', onAbort);
        settle(value);
      };
      pending.set(id, { resolve: done(resolve), reject: done(reject), ...(onProgress && { onProgress }) });
      const failed = (error: unknown) => {
        if (pending.delete(id)) done(reject)(error);
      };
      if (worker) {
        try {
          worker.postMessage(request);
        } catch (error) {
          failed(error);
        }
      } else {
        host!.then((h) => h.handle(request)).catch((error: unknown) => failed(new PdfExportError('internal', error instanceof Error ? error.message : String(error))));
      }
    });
  }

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
    async exportPrintable(printable, { signal } = {}) {
      signal?.throwIfAborted();
      start();
      const event = await send({ type: 'export', protocolVersion: PDF_PROTOCOL_VERSION, id: `pdf-${++next}`, printable }, signal);
      return new Uint8Array((event as Extract<Finished, { type: 'done' }>).bytes);
    },
    async readFont(font) {
      start();
      const timer = setTimeout(() => crash('This font took too long to read. Try another TTF or OTF file.', 'fonts'), READ_FONT_TIMEOUT_MS);
      try {
        const event = await send({ type: 'read-font', protocolVersion: PDF_PROTOCOL_VERSION, id: `pdf-${++next}`, font });
        return (event as Extract<Finished, { type: 'font-read' }>).font;
      } finally {
        clearTimeout(timer);
      }
    },
    async exportBook(spec, { onProgress, signal, creationDate, font } = {}) {
      signal?.throwIfAborted();
      start();
      // Only the theme lists the book uses, loaded here: the worker fetches nothing but fonts.
      const { bookThemeIds } = await import('@lib/book/export');
      const lists = await Promise.all(
        bookThemeIds(spec).map(async (id) => {
          const list = await loadWordList(id).catch((error: unknown) => {
            throw new PdfExportError('internal', `The “${id}” word list couldn’t be loaded: ${error instanceof Error ? error.message : String(error)}`);
          });
          return [id, list] as const;
        }),
      );
      signal?.throwIfAborted();
      // A missing list stays out: the layout reports it as a blocking issue.
      const wordLists: WordLists = Object.fromEntries(lists.filter((entry): entry is readonly [string, BookWordList] => entry[1] !== null));
      start();
      const book = { spec, wordLists, ...(creationDate && { creationDate }), ...(font && { font }) };
      const event = await send({ type: 'export-book', protocolVersion: PDF_PROTOCOL_VERSION, id: `pdf-${++next}`, book }, signal, onProgress);
      const { bytes, fileName, report } = event as Extract<Finished, { type: 'book-done' }>;
      return { blob: new Blob([bytes], { type: 'application/pdf' }), fileName, report };
    },
    async exportCoverTemplate(template, { signal } = {}) {
      signal?.throwIfAborted();
      start();
      const event = await send({ type: 'export-cover-template', protocolVersion: PDF_PROTOCOL_VERSION, id: `pdf-${++next}`, template }, signal);
      return new Uint8Array((event as Extract<Finished, { type: 'done' }>).bytes);
    },
    dispose() {
      crash('The PDF client was disposed.');
      listeners.clear();
    },
  };
}
