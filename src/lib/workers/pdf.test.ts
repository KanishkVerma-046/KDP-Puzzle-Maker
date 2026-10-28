import { describe, expect, it } from 'vitest';
import { generateWordSearch } from '@lib/puzzles';
import { inspectPdf, loadFontBytes } from '../pdf/__tests__/harness';
import { createPdfClient, PdfExportError, type PdfWorkerLike } from './pdf-client';
import { PDF_FONT_URLS } from './pdf-fonts';
import { createPdfHost, type FontLoader } from './pdf-host';
import { PDF_PROTOCOL_VERSION, type PdfEvent, type PrintableRequest } from './pdf-protocol';

const localFonts: FontLoader = async (ids) => loadFontBytes(ids);
const result = generateWordSearch({ words: ['Cat', 'Dog', 'Horse', 'Rabbit'], size: 12, directions: ['E', 'S'], seed: 3 });
const printable: PrintableRequest = { kind: 'wordsearch', result, pageSize: 'letter', includeAnswerPage: true, largePrint: false, title: 'Pets' };

/** Runs the real host, cloning messages both ways and delivering them asynchronously. */
class FakePdfWorker implements PdfWorkerLike {
  terminated = false;
  private listeners = new Map<string, ((e: { data?: unknown; message?: string }) => void)[]>();
  private host = createPdfHost((e) => this.emit(structuredClone(e)), localFonts);

  constructor() {
    setTimeout(() => this.emit({ type: 'ready', protocolVersion: PDF_PROTOCOL_VERSION }), 0);
  }
  postMessage(message: unknown) {
    const data = structuredClone(message);
    setTimeout(() => void this.host.handle(data), 0);
  }
  terminate() {
    this.terminated = true;
  }
  addEventListener(type: string, listener: (e: { data?: unknown; message?: string }) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  dispatch(type: string, event: { data?: unknown; message?: string }) {
    if (!this.terminated) for (const l of this.listeners.get(type) ?? []) l(event);
  }
  emit(data: unknown) {
    this.dispatch('message', { data });
  }
}

describe('createPdfHost', () => {
  const run = async (message: unknown, loadFonts = localFonts) => {
    const events: PdfEvent[] = [];
    await createPdfHost((e) => events.push(e), loadFonts).handle(message);
    return events;
  };

  it('answers an export with the PDF bytes, fetching only the fonts it needs', async () => {
    const asked: string[][] = [];
    const [event] = await run({ type: 'export', protocolVersion: PDF_PROTOCOL_VERSION, id: 'a', printable }, async (ids) => {
      asked.push([...ids]);
      return loadFontBytes(ids);
    });
    expect(asked).toEqual([['geist-medium', 'geist-regular', 'geist-semibold']]);
    expect(event).toMatchObject({ type: 'done', id: 'a' });
    const pdf = await inspectPdf(new Uint8Array((event as { bytes: ArrayBuffer }).bytes));
    expect(pdf.pageCount).toBe(2);
  });

  it('turns a puzzle that does not fit into a doesnt-fit error with the renderer’s message', async () => {
    const big = generateWordSearch({ words: ['Cat', 'Dog'], size: 25, directions: ['E'], seed: 1 });
    const [event] = await run({ type: 'export', protocolVersion: PDF_PROTOCOL_VERSION, id: 'b', printable: { ...printable, result: big, pageSize: '5x8', largePrint: true } });
    expect(event).toMatchObject({ type: 'error', id: 'b', code: 'doesnt-fit', message: expect.stringMatching(/doesn’t fit/) });
  });

  it('reports fonts that cannot be fetched, and protocol mismatches', async () => {
    const [fonts] = await run({ type: 'export', protocolVersion: PDF_PROTOCOL_VERSION, id: 'c', printable }, async () => {
      throw new Error('offline');
    });
    expect(fonts).toMatchObject({ code: 'fonts', message: 'The PDF fonts couldn’t be loaded: offline' });
    const [protocol] = await run({ type: 'export', protocolVersion: 99, id: 'd', printable });
    expect(protocol).toMatchObject({ code: 'protocol', id: 'd' });
  });
});

describe('createPdfClient', () => {
  it('goes idle → loading → ready on prefetch, and exports through the worker', async () => {
    const workers: FakePdfWorker[] = [];
    const client = createPdfClient({ createWorker: () => (workers.push(new FakePdfWorker()), workers.at(-1)!) });
    const seen: string[] = [];
    client.subscribe((s) => seen.push(s));
    expect(client.status).toBe('idle');
    client.prefetch();
    client.prefetch();
    expect(workers).toHaveLength(1);
    const bytes = await client.exportPrintable(printable);
    expect(seen).toEqual(['loading', 'ready']);
    expect((await inspectPdf(bytes)).pageCount).toBe(2);
    expect(workers).toHaveLength(1);
  });

  it('rejects with the error code', async () => {
    const client = createPdfClient({ createWorker: () => new FakePdfWorker() });
    const big = generateWordSearch({ words: ['Cat', 'Dog'], size: 25, directions: ['E'], seed: 1 });
    const error = await client.exportPrintable({ ...printable, result: big, pageSize: '5x8', largePrint: true }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PdfExportError);
    expect((error as PdfExportError).code).toBe('doesnt-fit');
  });

  it('rejects pending exports when the worker crashes, and starts a new one next time', async () => {
    const workers: FakePdfWorker[] = [];
    const client = createPdfClient({ createWorker: () => (workers.push(new FakePdfWorker()), workers.at(-1)!) });
    const run = client.exportPrintable(printable);
    workers[0]!.dispatch('error', { message: 'boom' });
    await expect(run).rejects.toMatchObject({ code: 'crashed', message: 'The PDF worker crashed: boom.' });
    expect(client.status).toBe('idle');
    await client.exportPrintable(printable);
    expect(workers).toHaveLength(2);
  });

  it('stops waiting when aborted', async () => {
    const client = createPdfClient({ createWorker: () => new FakePdfWorker() });
    const controller = new AbortController();
    const run = client.exportPrintable(printable, { signal: controller.signal });
    controller.abort(new DOMException('stop', 'AbortError'));
    await expect(run).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('runs on the main thread without Worker', async () => {
    const client = createPdfClient({ createWorker: null, createHost: async (post) => createPdfHost(post, localFonts) });
    client.prefetch();
    expect(client.status).toBe('loading');
    const bytes = await client.exportPrintable(printable);
    expect(client.status).toBe('ready');
    expect((await inspectPdf(bytes)).pageCount).toBe(2);
  });

  it('falls back to the main thread when the worker cannot be created', async () => {
    const client = createPdfClient({
      createWorker: () => {
        throw new Error('blocked');
      },
      createHost: async (post) => createPdfHost(post, localFonts),
    });
    expect((await inspectPdf(await client.exportPrintable(printable))).pageCount).toBe(2);
  });
});

describe('PDF font URLs', () => {
  it('has a URL for every PDF font', () => {
    for (const url of Object.values(PDF_FONT_URLS)) expect(url).toMatch(/\.ttf/);
  });
});
