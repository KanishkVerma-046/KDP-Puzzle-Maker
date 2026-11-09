import { beforeAll, describe, expect, it } from 'vitest';
import type { BookExportProgress } from '@lib/book/export';
import { planJobs } from '@lib/book/jobs';
import { layoutBook } from '@lib/book/layout';
import { preflightBook } from '@lib/book/preflight';
import { renderBook, resultsByLabel } from '@lib/book/render';
import { bookPreset } from '@lib/book/presets';
import { defaultSection } from '@lib/book/spec';
import { PdfGuardError } from '@lib/pdf';
import { inspectPdf, loadFontBytes, pdfProblems } from '@lib/pdf/__tests__/harness';
import { loadWordLists } from '@lib/wordlists/catalog';
import { SMALL_BOOK } from './__tests__/books';
import { BookExportError, exportBookBytes, type BookExportOptions } from './book-export';
import type { PuzzleItem } from './protocol';
import { runJobNow } from './run-now';

/*
 * The book export pipeline in this thread (the worker runs the same function): progress
 * over both phases, cancel between puzzles and between pages, refusals with plain
 * messages, and the same bytes as laying out, generating and rendering by hand.
 */

const wordLists = Object.fromEntries(loadWordLists().map((l) => [l.id, { title: l.title, words: l.words }]));
const DATE = '2026-10-29T00:00:00.000Z';
const loadFonts: BookExportOptions['loadFonts'] = async (ids) => loadFontBytes(ids);

describe('exportBookBytes', () => {
  let progress: BookExportProgress[];
  let result: Awaited<ReturnType<typeof exportBookBytes>>;
  beforeAll(async () => {
    progress = [];
    result = await exportBookBytes({ spec: SMALL_BOOK, wordLists, creationDate: DATE }, { loadFonts, onProgress: (p) => progress.push(p), progressIntervalMs: 0 });
  }, 60_000);

  it('makes the same bytes as layout, puzzles and renderBook by hand (easiest-first order included)', async () => {
    const layout = layoutBook(SMALL_BOOK, { wordLists, year: 2026 });
    const plan = planJobs(layout, { wordLists });
    const items = (await runJobNow({ jobId: 'ref', bookSeed: plan.bookSeed, items: plan.items })) as PuzzleItem[];
    const bytes = await renderBook(layout, resultsByLabel(items), { fonts: loadFontBytes(), creationDate: new Date(DATE) });
    expect(result.bytes).toEqual(bytes);
    const pdf = await inspectPdf(result.bytes);
    expect(pdf.pageCount).toBe(result.report.pages.total);
    expect(result.report).toEqual(preflightBook(layout));
  });

  it('names the file after the title and trim', () => {
    expect(result.fileName).toBe('big-book-of-word-search-6x9.pdf');
  });

  it('reports puzzles, then pages, on one bar that only moves forward and ends at 100%', () => {
    const phases = progress.map((p) => p.phase);
    expect(phases.indexOf('pages')).toBeGreaterThan(0);
    expect(phases.slice(phases.indexOf('pages')).every((p) => p === 'pages')).toBe(true);
    for (let i = 1; i < progress.length; i++) expect(progress[i]!.fraction).toBeGreaterThanOrEqual(progress[i - 1]!.fraction);
    expect(progress[0]!).toMatchObject({ phase: 'puzzles', done: 0, total: 26, fraction: 0 });
    const puzzles = progress.filter((p) => p.phase === 'puzzles');
    expect(puzzles.at(-1)).toMatchObject({ done: 26, message: 'Making puzzles 26 of 26' });
    const pages = progress.filter((p) => p.phase === 'pages');
    // Every page, then 100% once the PDF is saved.
    const total = result.report.pages.total;
    expect(pages.map((p) => p.done)).toEqual([...Array.from({ length: total }, (_, i) => i + 1), total]);
    expect(progress.at(-1)).toMatchObject({ phase: 'pages', done: result.report.pages.total, fraction: 1 });
  });

  it('throttles progress: each phase’s first and last always, the rest at most every interval', async () => {
    let t = 0;
    const seen: BookExportProgress[] = [];
    await exportBookBytes({ spec: SMALL_BOOK, wordLists, creationDate: DATE }, { loadFonts, onProgress: (p) => seen.push(p), now: () => (t += 10), progressIntervalMs: 50 });
    expect(seen.length).toBeLessThan(progress.length);
    expect(seen[0]).toMatchObject({ phase: 'puzzles', done: 0 });
    expect(seen.find((p) => p.phase === 'pages')).toMatchObject({ done: 1 });
    expect(seen.filter((p) => p.phase === 'puzzles').at(-1)).toMatchObject({ done: 26 });
    expect(seen.at(-1)!.fraction).toBe(1);
  });
});

describe('exportBookBytes refuses or stops', () => {
  const run = (spec: unknown, options: Partial<BookExportOptions> = {}) => exportBookBytes({ spec, wordLists, creationDate: DATE }, { loadFonts, ...options });
  const failure = async (promise: Promise<unknown>) => {
    try {
      await promise;
    } catch (error) {
      expect(error).toBeInstanceOf(BookExportError);
      return error as BookExportError;
    }
    throw new Error('expected a refusal');
  };

  it('a book with blocking issues, with every message and nothing made', async () => {
    let fonts = 0;
    const spec = { ...SMALL_BOOK, trim: '5x8', largePrint: true, sections: [{ ...defaultSection('wordsearch', 's1'), count: 2, gridSize: 25 }] };
    const error = await failure(run(spec, { loadFonts: async (ids) => (fonts++, loadFontBytes(ids)) }));
    expect(error.code).toBe('blocked');
    const codes = error.details.issues!.map((i) => i.code);
    expect(codes).toEqual(expect.arrayContaining(['page-count-too-low', 'puzzles-dont-fit']));
    expect(error.details.issues!.every((i) => i.severity === 'error')).toBe(true);
    for (const issue of error.details.issues!) expect(error.message).toContain(issue.message);
    expect(fonts).toBe(0);
  });

  it('warnings alone (blank pages) don’t block', async () => {
    expect(preflightBook(layoutBook(SMALL_BOOK, { wordLists })).issues.warnings.map((i) => i.code)).toContain('blank-pages');
    await expect(run(SMALL_BOOK, { progressIntervalMs: 0 })).resolves.toMatchObject({ fileName: 'big-book-of-word-search-6x9.pdf' });
  }, 60_000);

  it('a cancel between puzzles: stops before the next one, makes no PDF', async () => {
    let stop = false;
    let fonts = false;
    const seen: BookExportProgress[] = [];
    const error = await failure(
      run(SMALL_BOOK, {
        progressIntervalMs: 0,
        onProgress: (p) => {
          seen.push(p);
          if (p.phase === 'puzzles' && p.done === 5) stop = true;
        },
        isCancelled: () => stop,
        loadFonts: async (ids) => ((fonts = true), loadFontBytes(ids)),
      }),
    );
    expect(error.code).toBe('cancelled');
    expect(seen.at(-1)).toMatchObject({ phase: 'puzzles', done: 5 });
    expect(fonts).toBe(true); // fetched alongside, never drawn with
  });

  it('a cancel between pages: stops after the page in hand', async () => {
    let stop = false;
    const seen: BookExportProgress[] = [];
    const error = await failure(
      run(SMALL_BOOK, {
        progressIntervalMs: 0,
        onProgress: (p) => {
          seen.push(p);
          if (p.phase === 'pages' && p.done === 3) stop = true;
        },
        isCancelled: () => stop,
      }),
    );
    expect(error.code).toBe('cancelled');
    expect(seen.at(-1)).toMatchObject({ phase: 'pages', done: 3 });
  }, 60_000);

  it('a puzzle the engine can’t make, naming it with its seed', async () => {
    // Twelve long words in a 10 × 10 grid: the bank fits the page, the grid can't hold them all.
    const list = ['ABCDEFGHIJ', 'BCDEFGHIJK', 'CDEFGHIJKL', 'DEFGHIJKLM', 'EFGHIJKLMN', 'FGHIJKLMNO', 'GHIJKLMNOP', 'HIJKLMNOPQ', 'IJKLMNOPQR', 'JKLMNOPQRS', 'KLMNOPQRST', 'LMNOPQRSTU'];
    const spec = { ...SMALL_BOOK, sections: [{ ...defaultSection('wordsearch', 'w1'), count: 30, gridSize: 10, wordsPerPuzzle: 12, words: { source: 'custom', list } }] };
    const error = await failure(run(spec));
    expect(error.code).toBe('engine');
    expect(error.details.puzzle).toMatchObject({ label: 'w1-p1', shown: 'Section 1 (Word Search), puzzle 1' });
    expect(typeof error.details.puzzle!.seed).toBe('number');
  });

  it('fonts that can’t be fetched', async () => {
    const error = await failure(run(SMALL_BOOK, { loadFonts: () => Promise.reject(new Error('offline')) }));
    expect(error).toMatchObject({ code: 'fonts', message: 'The PDF fonts couldn’t be loaded: offline' });
  });

  it('a guard error while drawing keeps the puzzle it came from', async () => {
    const guard = new PdfGuardError('test guard');
    Object.assign(guard, { puzzle: { label: 's2-p3', seed: 7, shown: 'Puzzle 9' } });
    const error = await failure(
      run(SMALL_BOOK, {
        progressIntervalMs: 0,
        onProgress: (p) => {
          if (p.phase === 'pages' && p.done === 2) throw guard;
        },
      }),
    );
    expect(error).toMatchObject({ code: 'guard', message: 'test guard', details: { puzzle: { label: 's2-p3', seed: 7, shown: 'Puzzle 9' } } });
  }, 60_000);
});

describe('the kids-sudoku preset (T20b)', () => {
  it('exports a valid PDF: 4 × 4 then 6 × 6, no puzzle twice, every page the planned size', { timeout: 120_000 }, async () => {
    const { spec } = bookPreset('kids-sudoku')!;
    const result = await exportBookBytes({ spec, wordLists, creationDate: DATE }, { loadFonts });
    const pdf = await inspectPdf(result.bytes);
    expect(pdf.pageCount).toBe(result.report.pages.total);
    const layout = layoutBook(spec, { wordLists, year: 2026 });
    expect(pdfProblems(pdf, layout.pages.map(() => ({ width: 612, height: 792 })))).toEqual([]);
    const plan = planJobs(layout, { wordLists });
    const items = (await runJobNow({ jobId: 'kids', bookSeed: plan.bookSeed, items: plan.items })) as PuzzleItem[];
    const results = items.map((i) => (i.kind === 'sudoku' ? i.result : null)!);
    expect(results.map((r) => r.puzzle.length)).toEqual([...Array(60).fill(16), ...Array(60).fill(36)]);
    expect(new Set(results.map((r) => r.puzzle.join(','))).size).toBe(120);
    expect(new Set(results.slice(0, 60).map((r) => r.solution.join(''))).size).toBe(60);
    expect(new Set(results.slice(60).map((r) => r.solution.join(''))).size).toBe(60);
    const again = await exportBookBytes({ spec, wordLists, creationDate: DATE }, { loadFonts });
    expect(Buffer.from(again.bytes).equals(Buffer.from(result.bytes))).toBe(true);
  });
});

