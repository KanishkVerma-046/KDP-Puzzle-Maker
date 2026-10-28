import { describe, expect, it } from 'vitest';
import { contentBox, getTrim } from '@lib/kdp';
import { addPage, createDocument, drawAnswerThumbnail, drawMaze, drawSudoku, drawWordSearch, pageSizePt, thumbnailBoxes, type Box } from '@lib/pdf';
import { deriveSeed, generateMaze, generateSudoku, mazePresets, SUDOKU_DIFFICULTIES } from '@lib/puzzles';
import { inspectPdf, loadFontBytes, pdfProblems } from './__tests__/harness';
import { sampleWordSearch } from './__tests__/wordsearch-fixtures';

/*
 * A rough ~200-page mixed book on 6 × 9 in, assembled by hand (the real layout engine is
 * T14): 80 word searches one per page, 80 sudoku two per page, 40 mazes one per page,
 * then every solution as a thumbnail: word searches four per page (15 × 15 needs that at
 * this page count's wider gutter), sudoku and mazes six per page. Reports generation and PDF time,
 * file size and peak memory (run with `env -u CLAUDECODE -u AI_AGENT` to see the log),
 * and guards the size: a few MB at most.
 */

const PAGES = 80 + 40 + 40 + 80 / 4 + 120 / 6;
const MAX_BYTES = 5 * 1024 * 1024;

describe('~200-page mixed book', () => {
  it(`builds ${PAGES} pages within a few MB`, { timeout: 120_000 }, async () => {
    const trim = getTrim('6x9');
    const t0 = performance.now();
    const words = Array.from({ length: 80 }, (_, i) => sampleWordSearch({ seed: deriveSeed(1, `ws-${i}`), size: 15, count: 16 }));
    const sudoku = Array.from({ length: 80 }, (_, i) => generateSudoku({ difficulty: SUDOKU_DIFFICULTIES[i % 4]!, seed: deriveSeed(1, `su-${i}`) }));
    const medium = mazePresets.medium;
    const mazes = Array.from({ length: 40 }, (_, i) =>
      generateMaze({ cols: medium.cols.max, rows: medium.rows.max, algorithm: medium.algorithm, endpoints: medium.endpoints, seed: deriveSeed(1, `mz-${i}`) }),
    );
    const t1 = performance.now();

    const start = process.memoryUsage();
    let peak = start.rss;
    let peakHeap = start.heapUsed;
    const sample = () => {
      const now = process.memoryUsage();
      peak = Math.max(peak, now.rss);
      peakHeap = Math.max(peakHeap, now.heapUsed);
    };
    const doc = await createDocument({ title: 'Benchmark', author: 'Test', creationDate: new Date('2026-01-01T00:00:00Z'), fonts: loadFontBytes() });
    let pageNumber = 0;
    const next = (): { page: ReturnType<typeof addPage>; box: Box } => {
      pageNumber++;
      const { x, y, width, height } = contentBox({ trim, pageCount: PAGES, pageNumber, bleed: false });
      return { page: addPage(doc, { trim, bleed: false }), box: { x, y, width, height } };
    };
    const must = (fit: { ok: boolean; error?: string }) => {
      if (!fit.ok) throw new Error(fit.error);
    };

    words.forEach((w, i) => {
      const { page, box } = next();
      must(drawWordSearch(page, box, w, { mode: 'puzzle', puzzleNumber: i + 1, title: 'Animals' }));
    });
    for (let i = 0; i < sudoku.length; i += 2) {
      const { page, box } = next();
      const half = box.height / 2;
      must(drawSudoku(page, { ...box, y: box.y + half, height: half }, sudoku[i]!, { mode: 'puzzle', puzzleNumber: 81 + i }));
      must(drawSudoku(page, { ...box, height: half }, sudoku[i + 1]!, { mode: 'puzzle', puzzleNumber: 82 + i }));
    }
    mazes.forEach((m, i) => {
      const { page, box } = next();
      must(drawMaze(page, box, m, { mode: 'puzzle', minCellSizeIn: medium.minCellSizeIn, puzzleNumber: 161 + i }));
    });
    sample();
    const answers = [
      { perPage: 4, items: words.map((result) => ({ kind: 'wordsearch' as const, result })) },
      { perPage: 6, items: [...sudoku.map((result) => ({ kind: 'sudoku' as const, result })), ...mazes.map((result) => ({ kind: 'maze' as const, result }))] },
    ];
    let number = 0;
    for (const { perPage, items } of answers) {
      for (let i = 0; i < items.length; i += perPage) {
        const { page, box } = next();
        thumbnailBoxes(box, perPage).forEach((cell, k) => {
          const answer = items[i + k];
          if (answer) must(drawAnswerThumbnail(answer.kind, page, cell, answer.result as never, { label: `Puzzle ${++number}` }));
        });
      }
    }
    sample();
    const bytes = await doc.save();
    sample();
    const t2 = performance.now();

    console.log(
      `Book: ${pageNumber} pages, ${(bytes.length / 1024).toFixed(0)} KB; generate ${(t1 - t0).toFixed(0)} ms, ` +
        `PDF ${(t2 - t1).toFixed(0)} ms; peak RSS ${(peak / 2 ** 20).toFixed(0)} MB (${(start.rss / 2 ** 20).toFixed(0)} MB before the PDF), ` +
        `peak heap ${(peakHeap / 2 ** 20).toFixed(0)} MB (${(start.heapUsed / 2 ** 20).toFixed(0)} MB before)`,
    );
    expect(pageNumber).toBe(PAGES);
    expect(bytes.length).toBeLessThan(MAX_BYTES);
    const pdf = await inspectPdf(bytes);
    expect(pdfProblems(pdf, Array(PAGES).fill(pageSizePt({ trim, bleed: false })))).toEqual([]);
  });
});
