import { describe, expect, it } from 'vitest';
import { getTrim } from '@lib/kdp';
import { pageSizePt } from '@lib/pdf';
import { loadWordLists } from '@lib/wordlists/catalog';
import type { PuzzleItem } from '@lib/workers';
import { runJobNow } from '@lib/workers/run-now';
import { inspectPdf, loadFontBytes, pdfProblems } from '@lib/pdf/__tests__/harness';
import { planJobs } from './jobs';
import { layoutBook } from './layout';
import { createBookDocument, drawBook, resultsByLabel } from './render';
import { defaultBookSpec, defaultSection, type BookSpec } from './spec';

/*
 * The full mixed book in Node: 100 word searches one a page, 120 sudoku four a page (a
 * quarter of each level), 80 mazes two a page, every solution six a page: 228 pages on
 * 8.5 × 11 in. Reports generation and PDF time, file size and peak memory (run with
 * `env -u CLAUDECODE -u AI_AGENT` to see the log), and guards the size: a few MB at most.
 */

const PAGES = 228;
const MAX_BYTES = 5 * 1024 * 1024;
const wordLists = Object.fromEntries(loadWordLists().map((list) => [list.id, list]));

const spec: BookSpec = {
  ...defaultBookSpec(),
  title: 'The Big Puzzle Book',
  author: 'A. Writer',
  solutions: { include: true, perPage: 6 },
  sections: [
    { ...defaultSection('wordsearch', 's1'), count: 100, perPage: 1, words: { source: 'themes', themes: ['animals', 'ocean', 'garden', 'kitchen'] } },
    { ...defaultSection('sudoku', 's2'), count: 120, perPage: 4, difficulty: { easy: 25, medium: 25, hard: 25, expert: 25 } },
    { ...defaultSection('maze', 's3'), count: 80, perPage: 2 },
  ],
};

describe('the 228-page, 300-puzzle mixed book', () => {
  it(`renders ${PAGES} pages within a few MB`, { timeout: 300_000 }, async () => {
    const t0 = performance.now();
    const layout = layoutBook(spec, { wordLists, year: 2026 });
    expect(layout.issues.filter((i) => i.severity === 'error')).toEqual([]);
    const jobs = planJobs(layout, { wordLists });
    const items = (await runJobNow({ jobId: 'bench', bookSeed: jobs.bookSeed, items: jobs.items })) as PuzzleItem[];
    const results = resultsByLabel(items);
    const t1 = performance.now();

    const start = process.memoryUsage();
    let peak = start.rss;
    let peakHeap = start.heapUsed;
    const sample = () => {
      const now = process.memoryUsage();
      peak = Math.max(peak, now.rss);
      peakHeap = Math.max(peakHeap, now.heapUsed);
    };
    const doc = await createBookDocument(layout, { fonts: loadFontBytes(), creationDate: new Date('2026-10-29T00:00:00Z') });
    const pages = drawBook(doc, layout, results, { year: 2026 });
    sample();
    const t2 = performance.now();
    const bytes = await doc.save();
    sample();
    const t3 = performance.now();

    const mb = (n: number) => (n / 2 ** 20).toFixed(0);
    console.log(
      `Book: ${pages.length} pages, ${(bytes.length / 1024).toFixed(0)} KB; layout and puzzles ${(t1 - t0).toFixed(0)} ms, ` +
        `PDF ${(t3 - t1).toFixed(0)} ms (drawing ${(t2 - t1).toFixed(0)}, saving ${(t3 - t2).toFixed(0)}); ` +
        `peak RSS ${mb(peak)} MB (${mb(start.rss)} MB before the PDF), peak heap ${mb(peakHeap)} MB (${mb(start.heapUsed)} MB before)`,
    );
    expect(layout.pageCount).toBe(PAGES);
    expect(bytes.length).toBeLessThan(MAX_BYTES);
    const pdf = await inspectPdf(bytes);
    expect(pdfProblems(pdf, Array(PAGES).fill(pageSizePt({ trim: getTrim(spec.trim), bleed: false })))).toEqual([]);
  });
});
