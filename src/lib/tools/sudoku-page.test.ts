import { describe, expect, it } from 'vitest';
import { createDocument, fontMetrics, renderPrintable } from '@lib/pdf';
import { generateSudoku } from '@lib/puzzles';
import { loadFontBytes } from '../pdf/__tests__/harness';
import { levelLabel, sheetLevelLabel } from './sudoku';
import { sudokuPage, type SudokuPageOptions } from './sudoku-page';

const fonts = loadFontBytes();
const results = [1, 2, 3, 4, 5, 6].map((seed) => generateSudoku({ difficulty: 'hard', seed }));

/** What the PDF writer records for the same printable: its elements per page. */
async function pdfPages(count: number, options: Omit<SudokuPageOptions, 'mode'>) {
  const doc = await createDocument({ title: 'T', author: 'A', fonts, record: true, creationDate: new Date(0) });
  return renderPrintable(doc, {
    kind: 'sudoku',
    results: results.slice(0, count),
    difficultyLabel: levelLabel('hard'),
    pageSize: options.pageSize,
    includeAnswerPage: true,
    largePrint: options.largePrint,
    title: options.title,
    ...(options.credit !== null && { credit: options.credit }),
  });
}

describe('sudokuPage', () => {
  it.each([
    { count: 1, pageSize: 'letter', largePrint: false, title: 'Sudoku', credit: null },
    { count: 2, pageSize: 'a4', largePrint: true, title: 'Sudoku', credit: true },
    { count: 4, pageSize: '6x9', largePrint: false, title: '', credit: null },
    { count: 6, pageSize: 'letter', largePrint: false, title: 'Class 4B', credit: false },
  ] as const)('matches the PDF page for page: every digit, label and line ($count on $pageSize)', async ({ count, ...options }) => {
    const pages = await pdfPages(count, options);
    for (const [i, mode] of (['puzzle', 'answer'] as const).entries()) {
      const model = sudokuPage(results.slice(0, count), { ...options, mode });
      if (!model.ok) throw new Error(model.error);
      const { page } = model;
      const pdf = pages[i]!.page;
      expect({ width: page.width, height: page.height }).toEqual({ width: pages[i]!.page.width, height: pages[i]!.page.height });

      const pdfTexts = pdf.elements.filter((e) => e.kind === 'text');
      expect(page.texts.map((t) => t.text)).toEqual(pdfTexts.map((e) => e.text));
      page.texts.forEach((t, k) => {
        const e = pdfTexts[k]!;
        if (e.kind !== 'text') return;
        expect(t.font, t.text).toBe(e.font);
        expect(t.size).toBeCloseTo(e.size, 6);
        expect(t.role === 'answer', t.text).toBe(e.role === 'answer');
        const pdfX = t.anchor === 'middle' ? e.bbox.x + e.bbox.width / 2 : e.bbox.x;
        expect(t.x, t.text).toBeCloseTo(pdfX, 2);
        expect(t.y, t.text).toBeCloseTo(page.height - (e.bbox.y - fontMetrics(e.font).descent * e.size), 2);
      });
      // Every text item in the PDF's fill: black, or the answer grey for filled-in digits.
      expect(page.texts.map((t) => t.shade)).toEqual(pdfTexts.map((e) => e.kind === 'text' && e.shade));

      // Lines and frames in the PDF's order and weights.
      const pdfPaths = pdf.elements.filter((e) => e.kind === 'path');
      const perPuzzle = 16;
      expect(page.lines).toHaveLength(perPuzzle * count);
      expect(page.frames).toHaveLength(count);
      expect(pdfPaths).toHaveLength((perPuzzle + 1) * count);
      for (let p = 0; p < count; p++) {
        const lines = pdfPaths.slice(p * 17, p * 17 + 16);
        lines.forEach((e, k) => expect(e.kind === 'path' && e.stroke!.width).toBe(page.lines[p * 16 + k]!.width));
        const frame = pdfPaths[p * 17 + 16]!;
        const f = page.frames[p]!;
        expect(f.x).toBeCloseTo(frame.bbox.x + f.strokeWidth / 2, 2);
        expect(f.width).toBeCloseTo(frame.bbox.width - f.strokeWidth, 2);
        expect(f.y).toBeCloseTo(page.height - (frame.bbox.y + frame.bbox.height - f.strokeWidth / 2), 2);
      }

      // The digits, puzzle by puzzle, are the engine's grids.
      const digits = page.texts.filter((t) => t.role === 'given' || t.role === 'answer').map((t) => Number(t.text));
      const expected = results.slice(0, count).flatMap((r) => (mode === 'answer' ? r.solution : r.puzzle.filter(Boolean)));
      expect(digits).toEqual(expected);
    }
  });

  it('marks filled-in digits as answers and givens as givens on the answer page', () => {
    const model = sudokuPage(results.slice(0, 1), { pageSize: 'letter', largePrint: false, title: 'S', credit: null, mode: 'answer' });
    if (!model.ok) throw new Error(model.error);
    const answers = model.page.texts.filter((t) => t.role === 'answer');
    expect(answers).toHaveLength(81 - results[0]!.rating.clueCount);
    expect(new Set(answers.map((t) => t.font))).toEqual(new Set(['geist-regular']));
    expect(new Set(model.page.texts.filter((t) => t.role === 'given').map((t) => t.font))).toEqual(new Set(['geist-semibold']));
  });

  it('refuses a page the PDF would refuse', () => {
    expect(sudokuPage(results, { pageSize: '5x8', largePrint: true, title: 'S', credit: null, mode: 'puzzle' })).toMatchObject({ ok: false, error: expect.stringMatching(/doesn’t fit/) });
    expect(sudokuPage(results.slice(0, 5), { pageSize: 'letter', largePrint: false, title: 'S', credit: null, mode: 'puzzle' }).ok).toBe(false);
  });

  it.each([
    { size: 4, count: 1, pageSize: 'letter' },
    { size: 4, count: 6, pageSize: 'a4' },
    { size: 6, count: 4, pageSize: 'letter' },
    { size: 6, count: 2, pageSize: '8.5x11' },
  ] as const)('matches the PDF for $size × $size grids: digits, box lines and frames ($count on $pageSize)', async ({ size, count, pageSize }) => {
    const small = [1, 2, 3, 4, 5, 6].map((seed) => generateSudoku({ size, difficulty: 'easy', seed })).slice(0, count);
    const doc = await createDocument({ title: 'T', author: 'A', fonts, record: true, creationDate: new Date(0) });
    const pages = renderPrintable(doc, { kind: 'sudoku', results: small, difficultyLabel: sheetLevelLabel('easy', size), pageSize, includeAnswerPage: true, largePrint: false, title: 'Sudoku' });
    for (const [i, mode] of (['puzzle', 'answer'] as const).entries()) {
      const model = sudokuPage(small, { pageSize, largePrint: false, title: 'Sudoku', credit: null, mode });
      if (!model.ok) throw new Error(model.error);
      const { page } = model;
      const pdf = pages[i]!.page;
      const pdfTexts = pdf.elements.filter((e) => e.kind === 'text');
      expect(page.texts.map((t) => t.text)).toEqual(pdfTexts.map((e) => e.text));
      expect(page.texts.some((t) => t.text.includes(`${size} × ${size} · Easy`))).toBe(true);
      const pdfPaths = pdf.elements.filter((e) => e.kind === 'path');
      const perPuzzle = 2 * (size - 1);
      expect(page.lines).toHaveLength(perPuzzle * count);
      expect(pdfPaths).toHaveLength((perPuzzle + 1) * count);
      for (let p = 0; p < count; p++) {
        pdfPaths.slice(p * (perPuzzle + 1), p * (perPuzzle + 1) + perPuzzle).forEach((e, k) => {
          const line = page.lines[p * perPuzzle + k]!;
          if (e.kind !== 'path') throw new Error('path');
          expect(e.stroke!.width).toBe(line.width);
          // The same line: its centre in SVG coordinates.
          expect((line.x1 + line.x2) / 2).toBeCloseTo(e.bbox.x + e.bbox.width / 2, 2);
          expect((line.y1 + line.y2) / 2).toBeCloseTo(page.height - (e.bbox.y + e.bbox.height / 2), 2);
        });
      }
      const digits = page.texts.filter((t) => t.role === 'given' || t.role === 'answer').map((t) => Number(t.text));
      expect(digits).toEqual(small.flatMap((r) => (mode === 'answer' ? r.solution : r.puzzle.filter(Boolean))));
    }
  });
});
