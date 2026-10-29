import { describe, expect, it } from 'vitest';
import type { BookExportProgress } from '@lib/book/export';
import { defaultSection, type SectionSpec } from '@lib/book/spec';
import { inspectPdf } from '@lib/pdf/__tests__/harness';
import { loadWordLists } from '@lib/wordlists/catalog';
import { FakePdfWorker, localFonts } from './__tests__/fake-pdf-worker';
import { SMALL_BOOK } from './__tests__/books';
import { createPdfClient, PdfExportError } from './pdf-client';
import { createPdfHost } from './pdf-host';
import type { PdfEvent } from './pdf-protocol';

/*
 * exportBook through the client: on the main thread (the fallback, as Vitest has no
 * Worker) and through a fake worker running the real host. Progress, cancel, refusals,
 * the file name, and which word lists are loaded.
 */

const lists = new Map(loadWordLists().map((l) => [l.id, { title: l.title, words: l.words }]));
const DATE = '2026-10-29T00:00:00.000Z';

function mainThread() {
  const loaded: string[] = [];
  const events: PdfEvent[] = [];
  const client = createPdfClient({
    createWorker: null,
    createHost: async (post) => createPdfHost((e) => (events.push(e), post(e)), localFonts),
    loadWordList: async (id) => (loaded.push(id), lists.get(id) ?? null),
  });
  return { client, loaded, events };
}

const abortError = () => new DOMException('Stopped', 'AbortError');

describe('exportBook on the main thread', () => {
  it('reports progress in order up to 100%, and returns the PDF, its file name and the preflight report', async () => {
    const { client, loaded } = mainThread();
    const seen: BookExportProgress[] = [];
    const { blob, fileName, report } = await client.exportBook(SMALL_BOOK, { creationDate: DATE, onProgress: (p) => seen.push(p) });
    expect(fileName).toBe('big-book-of-word-search-6x9.pdf');
    expect(blob.type).toBe('application/pdf');
    const pdf = await inspectPdf(new Uint8Array(await blob.arrayBuffer()));
    expect(pdf.pageCount).toBe(report.pages.total);
    expect(report.ok).toBe(true);
    // Only the themes the book uses were loaded.
    expect(loaded.sort()).toEqual(['animals', 'ocean']);
    expect(seen[0]).toMatchObject({ phase: 'puzzles', done: 0, fraction: 0 });
    for (let i = 1; i < seen.length; i++) expect(seen[i]!.fraction).toBeGreaterThanOrEqual(seen[i - 1]!.fraction);
    expect(seen.some((p) => p.phase === 'pages')).toBe(true);
    expect(seen.at(-1)).toMatchObject({ fraction: 1, message: `Building pages ${report.pages.total} of ${report.pages.total}` });
  }, 60_000);

  it('makes the same bytes twice with a fixed creation date', async () => {
    const { client } = mainThread();
    const a = await client.exportBook(SMALL_BOOK, { creationDate: DATE });
    const b = await client.exportBook(SMALL_BOOK, { creationDate: DATE });
    expect(new Uint8Array(await a.blob.arrayBuffer())).toEqual(new Uint8Array(await b.blob.arrayBuffer()));
  }, 60_000);

  it('refuses a book with blocking issues, with their messages', async () => {
    const { client } = mainThread();
    const spec = { ...SMALL_BOOK, sections: [{ ...defaultSection('sudoku', 's1'), count: 3 }] as SectionSpec[] };
    const error = (await client.exportBook(spec).catch((e: unknown) => e)) as PdfExportError;
    expect(error).toBeInstanceOf(PdfExportError);
    expect(error.code).toBe('blocked');
    expect(error.issues!.map((i) => i.code)).toContain('page-count-too-low');
    expect(error.message).toContain(error.issues![0]!.message);
  });

  it('refuses a theme that doesn’t exist through the layout, as a blocking issue', async () => {
    const { client } = mainThread();
    const spec = { ...SMALL_BOOK, sections: [{ ...defaultSection('wordsearch', 's1'), count: 30, words: { source: 'themes', themes: ['nope'] } }] as SectionSpec[] };
    const error = (await client.exportBook(spec).catch((e: unknown) => e)) as PdfExportError;
    expect(error.code).toBe('blocked');
    expect(error.issues!.map((i) => i.code)).toContain('word-list-missing');
  });

  it('cancels at once, stops the host between puzzles, and the next export works', async () => {
    const { client, events } = mainThread();
    const controller = new AbortController();
    const run = client.exportBook(SMALL_BOOK, {
      signal: controller.signal,
      onProgress: (p) => {
        if (p.phase === 'puzzles' && p.done >= 3) controller.abort(abortError());
      },
    });
    await expect(run).rejects.toMatchObject({ name: 'AbortError' });
    // The host notices the cancel at its next pause and ends with a 'cancelled' error, never a PDF.
    await expect.poll(() => events.some((e) => e.type === 'error' && e.code === 'cancelled'), { timeout: 5000 }).toBe(true);
    const id = (events.find((e) => e.type === 'progress') as { id: string }).id;
    expect(events.filter((e) => 'id' in e && e.id === id && e.type === 'progress').at(-1)).toMatchObject({ progress: { phase: 'puzzles' } });
    expect(events.some((e) => e.type === 'book-done')).toBe(false);
    await expect(client.exportBook(SMALL_BOOK, { creationDate: DATE })).resolves.toMatchObject({ fileName: 'big-book-of-word-search-6x9.pdf' });
  }, 60_000);

  it('cancels between pages too', async () => {
    const { client, events } = mainThread();
    const controller = new AbortController();
    const run = client.exportBook(SMALL_BOOK, {
      signal: controller.signal,
      onProgress: (p) => {
        if (p.phase === 'pages' && p.done >= 2) controller.abort(abortError());
      },
    });
    await expect(run).rejects.toMatchObject({ name: 'AbortError' });
    await expect.poll(() => events.some((e) => e.type === 'error' && e.code === 'cancelled'), { timeout: 5000 }).toBe(true);
    expect(events.some((e) => e.type === 'book-done')).toBe(false);
  }, 60_000);

  it('rejects at once when the signal is already aborted', async () => {
    const { client, loaded } = mainThread();
    const controller = new AbortController();
    controller.abort(abortError());
    await expect(client.exportBook(SMALL_BOOK, { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(loaded).toEqual([]);
  });
});

describe('exportBook through a worker', () => {
  it('exports there, and a cancel terminates the worker; the next export starts a fresh one', async () => {
    const workers: FakePdfWorker[] = [];
    const client = createPdfClient({
      createWorker: () => (workers.push(new FakePdfWorker()), workers.at(-1)!),
      loadWordList: async (id) => lists.get(id) ?? null,
    });
    const controller = new AbortController();
    const run = client.exportBook(SMALL_BOOK, {
      signal: controller.signal,
      onProgress: (p) => {
        if (p.done >= 2) controller.abort(abortError());
      },
    });
    await expect(run).rejects.toMatchObject({ name: 'AbortError' });
    expect(workers).toHaveLength(1);
    expect(workers[0]!.terminated).toBe(true);
    expect(client.status).toBe('idle');
    // The words travelled with the job: the worker fetches only fonts.
    const request = workers[0]!.posted[0] as { type: string; book: { wordLists: Record<string, unknown> } };
    expect(request.type).toBe('export-book');
    expect(Object.keys(request.book.wordLists).sort()).toEqual(['animals', 'ocean']);

    const { fileName, report } = await client.exportBook(SMALL_BOOK, { creationDate: DATE });
    expect(workers).toHaveLength(2);
    expect(workers[1]!.terminated).toBe(false);
    expect(fileName).toBe('big-book-of-word-search-6x9.pdf');
    expect(report.pages.total).toBeGreaterThanOrEqual(24);
  }, 60_000);
});
