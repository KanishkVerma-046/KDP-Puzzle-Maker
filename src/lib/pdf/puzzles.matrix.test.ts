import { describe, expect, it } from 'vitest';
import { contentBox, getTrim } from '@lib/kdp';
import {
  addPageOfSize,
  createDocument,
  drawAnswerThumbnail,
  drawMaze,
  drawSudoku,
  drawWordSearch,
  fitAnswerThumbnail,
  fitMaze,
  fitSudoku,
  fitWordSearch,
  mazeSpec,
  pageSizePt,
  printableLayout,
  thumbnailBoxes,
  wordSearchSpec,
  type Box,
  type PdfPage,
  type PuzzleMode,
} from '@lib/pdf';
import {
  generateMaze,
  generateSudoku,
  MAZE_ALGORITHMS,
  mazePresets,
  SUDOKU_DIFFICULTIES,
  type MazeDifficulty,
  type WordSearchDifficulty,
} from '@lib/puzzles';
import { elementProblems, inspectPdf, loadFontBytes, pdfProblems } from './__tests__/harness';
import { sampleWordSearch } from './__tests__/wordsearch-fixtures';

/*
 * ~50 seeds per puzzle type on the four common trims plus Letter and A4: every
 * difficulty and maze algorithm, puzzle and answer pages, large print on and off, and an
 * answer thumbnail (6 per page) of each. Every page passes the harness checks or is
 * refused with the documented error without drawing, and each fit check returns exactly
 * what its renderer did.
 */

const FIXED_DATE = new Date('2026-01-01T00:00:00Z');
const fonts = loadFontBytes();
const PAGE_SIZES = ['8.5x11', '8x10', '6x9', '5x8', 'letter', 'a4'];
const CASES_PER_SIZE = 9; // × 6 sizes = 54 seeds per type
const MAZE_LEVELS: MazeDifficulty[] = ['easy', 'medium', 'hard'];
const WS_LEVELS: WordSearchDifficulty[] = ['easy', 'medium', 'hard'];

function pageFor(sizeId: string, pageNumber: number): { size: { width: number; height: number }; box: Box } {
  if (sizeId === 'letter' || sizeId === 'a4') {
    const { size, box } = printableLayout(sizeId, { page: 1, credit: false, largePrint: false });
    return { size, box };
  }
  const trim = getTrim(sizeId);
  const { x, y, width, height } = contentBox({ trim, pageCount: 200, pageNumber, bleed: false });
  return { size: pageSizePt({ trim, bleed: false }), box: { x, y, width, height } };
}

interface Tally {
  drawn: number;
  refused: number;
}

/** Draws one case: puzzle page, answer page, one thumbnail. Returns the page sizes added. */
async function runSize(
  sizeId: string,
  drawCase: (i: number, ctx: { add: () => { page: PdfPage; box: Box }; mode: PuzzleMode; largePrint: boolean }) => void,
) {
  const doc = await createDocument({ title: sizeId, author: 'Test', creationDate: FIXED_DATE, fonts, record: true });
  const sizes: { width: number; height: number }[] = [];
  const add = () => {
    const { size, box } = pageFor(sizeId, sizes.length + 1);
    sizes.push(size);
    return { page: addPageOfSize(doc, size), box };
  };
  for (let k = 0; k < CASES_PER_SIZE; k++) {
    for (const mode of ['puzzle', 'answer'] as const) drawCase(k, { add, mode, largePrint: k % 2 === 1 });
  }
  return { doc, sizes };
}

/** Checks a drawn page, or that a refusal left it empty (the page is then removed). */
function check(
  ctx: { page: PdfPage; box: Box; label: string; largePrint: boolean; tally: Tally; sizes: unknown[] },
  fit: { ok: boolean; error?: string },
  refusal: RegExp,
) {
  const { page, box, label, largePrint, tally } = ctx;
  if (fit.ok) {
    tally.drawn++;
    expect(elementProblems(page.elements, box, { largePrint }), label).toEqual([]);
  } else {
    tally.refused++;
    expect(fit.error, label).toMatch(refusal);
    expect(page.elements, label).toEqual([]);
  }
}

describe.each(PAGE_SIZES)('every puzzle type on %s', (sizeId) => {
  const sizeIndex = PAGE_SIZES.indexOf(sizeId);
  const seedOf = (k: number) => sizeIndex * CASES_PER_SIZE + k + 1;

  async function finish(doc: Awaited<ReturnType<typeof createDocument>>, sizes: { width: number; height: number }[], refusedPages: number[]) {
    for (const index of refusedPages.sort((a, b) => b - a)) {
      doc.pdf.removePage(index);
      sizes.splice(index, 1);
    }
    const pdf = await inspectPdf(await doc.save());
    expect(pdfProblems(pdf, sizes)).toEqual([]);
  }

  it('word search', { timeout: 60_000 }, async () => {
    const tally: Tally = { drawn: 0, refused: 0 };
    const refusedPages: number[] = [];
    let pageIndex = 0;
    const { doc, sizes } = await runSize(sizeId, (k, { add, mode, largePrint }) => {
      const seed = seedOf(k);
      const size = 10 + ((seed * 7) % 16);
      const result = sampleWordSearch({ seed, size, difficulty: WS_LEVELS[seed % 3]!, count: Math.min(size, 20) });
      // Answer pages alternate between the two answer styles.
      const answerStyle = seed % 2 === 0 ? ('line' as const) : ('capsule' as const);
      const options = { mode, largePrint, puzzleNumber: seed, title: 'Animals', answerStyle };
      const { page, box } = add();
      const label = `${sizeId} ${size}×${size} seed ${seed} ${mode}${mode === 'answer' ? ` ${answerStyle}` : ''}${largePrint ? ' LP' : ''}`;
      const expected = fitWordSearch(box, wordSearchSpec(result), options);
      const fit = drawWordSearch(page, box, result, options);
      expect(fit, label).toEqual(expected);
      if (!fit.ok) refusedPages.push(pageIndex);
      pageIndex++;
      check({ page, box, label, largePrint, tally, sizes: [] }, fit, /doesn’t fit.*(or smaller|at most|larger trim size)|too wide/);
      if (mode === 'answer') {
        const thumbs = add();
        const cell = thumbnailBoxes(thumbs.box, 6, { largePrint })[k % 6]!;
        const options = { label: `Puzzle ${seed}`, largePrint, answerStyle };
        const t = drawAnswerThumbnail('wordsearch', thumbs.page, cell, result, options);
        expect(t, label).toEqual(fitAnswerThumbnail('wordsearch', cell, wordSearchSpec(result), options));
        if (!t.ok) refusedPages.push(pageIndex);
        pageIndex++;
        check({ page: thumbs.page, box: cell, label: `${label} thumbnail`, largePrint, tally, sizes: [] }, t, /fewer solutions on each page|too wide/);
      }
    });
    await finish(doc, sizes, refusedPages);
    expect(tally.drawn, `${sizeId}: ${tally.refused} refused`).toBeGreaterThan(0);
  });

  it('sudoku', { timeout: 60_000 }, async () => {
    const tally: Tally = { drawn: 0, refused: 0 };
    const refusedPages: number[] = [];
    let pageIndex = 0;
    const { doc, sizes } = await runSize(sizeId, (k, { add, mode, largePrint }) => {
      const seed = seedOf(k);
      const difficulty = SUDOKU_DIFFICULTIES[seed % SUDOKU_DIFFICULTIES.length]!;
      const result = generateSudoku({ difficulty, seed });
      // Odd seeds: two to a page (the top half of the box).
      const half = seed % 2 === 1;
      const { page, box: full } = add();
      const box = half ? { ...full, y: full.y + full.height / 2, height: full.height / 2 } : full;
      const options = { mode, largePrint, puzzleNumber: seed, difficultyLabel: difficulty };
      const label = `${sizeId} ${difficulty} seed ${seed} ${mode}${largePrint ? ' LP' : ''}${half ? ' half' : ''}`;
      const fit = drawSudoku(page, box, result, options);
      expect(fit, label).toEqual(fitSudoku(box, options));
      if (!fit.ok) refusedPages.push(pageIndex);
      pageIndex++;
      check({ page, box, label, largePrint, tally, sizes: [] }, fit, /digits would be [\d.]+\u00A0pt/);
      if (mode === 'answer') {
        const thumbs = add();
        const cell = thumbnailBoxes(thumbs.box, 6, { largePrint })[k % 6]!;
        const t = drawAnswerThumbnail('sudoku', thumbs.page, cell, result, { label: `Puzzle ${seed}`, largePrint });
        expect(t).toEqual(fitAnswerThumbnail('sudoku', cell, null, { label: `Puzzle ${seed}`, largePrint }));
        if (!t.ok) refusedPages.push(pageIndex);
        pageIndex++;
        check({ page: thumbs.page, box: cell, label: `${label} thumbnail`, largePrint, tally, sizes: [] }, t, /fewer solutions on each page/);
      }
    });
    await finish(doc, sizes, refusedPages);
    expect(tally.drawn).toBeGreaterThan(0);
  });

  it('maze', { timeout: 60_000 }, async () => {
    const tally: Tally = { drawn: 0, refused: 0 };
    const refusedPages: number[] = [];
    let pageIndex = 0;
    const { doc, sizes } = await runSize(sizeId, (k, { add, mode, largePrint }) => {
      const seed = seedOf(k);
      const preset = mazePresets[MAZE_LEVELS[seed % 3]!];
      const algorithm = MAZE_ALGORITHMS[Math.floor(seed / 3) % MAZE_ALGORITHMS.length]!;
      const { page, box } = add();
      // As the builder will: the largest size in the preset's range that fits; every third case
      // takes the range's maximum instead, so refusals are exercised too.
      const base = { endpoints: preset.endpoints, minCellSizeIn: preset.minCellSizeIn, mode, largePrint, puzzleNumber: seed };
      const limit = fitMaze(box, { ...base, cols: 2, rows: 2 }).largest ?? { cols: 2, rows: 2 };
      const pick = (range: { min: number; max: number }, most: number) => (k % 3 === 2 ? range.max : Math.max(range.min, Math.min(range.max, most)));
      const maze = generateMaze({ cols: pick(preset.cols, limit.cols), rows: pick(preset.rows, limit.rows), algorithm, seed, endpoints: preset.endpoints });
      const label = `${sizeId} ${maze.cols}×${maze.rows} ${algorithm} ${preset.endpoints} seed ${seed} ${mode}${largePrint ? ' LP' : ''}`;
      const fit = drawMaze(page, box, maze, base);
      expect(fit, label).toEqual(fitMaze(box, { ...mazeSpec(maze), ...base }));
      if (!fit.ok) refusedPages.push(pageIndex);
      pageIndex++;
      check({ page, box, label, largePrint, tally, sizes: [] }, fit, /maze doesn’t fit: its cells would be [\d.]+\u00A0in, under the [\d.]+\u00A0in minimum/);
      if (mode === 'answer') {
        const thumbs = add();
        const cell = thumbnailBoxes(thumbs.box, 6, { largePrint })[k % 6]!;
        const t = drawAnswerThumbnail('maze', thumbs.page, cell, maze, { label: `Puzzle ${seed}`, largePrint });
        expect(t).toEqual(fitAnswerThumbnail('maze', cell, mazeSpec(maze), { label: `Puzzle ${seed}`, largePrint }));
        if (!t.ok) refusedPages.push(pageIndex);
        pageIndex++;
        check({ page: thumbs.page, box: cell, label: `${label} thumbnail`, largePrint, tally, sizes: [] }, t, /fewer solutions on each page/);
      }
    });
    await finish(doc, sizes, refusedPages);
    expect(tally.drawn).toBeGreaterThan(tally.refused);
  });
});
