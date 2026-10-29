import { describe, expect, it } from 'vitest';
import { contentBox, getTrim, INTERIOR } from '@lib/kdp';
import {
  addPage,
  ANSWER_SHADE,
  createDocument,
  drawSudoku,
  fitSudoku,
  SHADES,
  SUDOKU_STYLES,
  type Box,
  type DrawnElement,
  type SudokuDrawOptions,
} from '@lib/pdf';
import { generateSudoku, type SudokuResult } from '@lib/puzzles';
import { elementProblems, inspectPdf, loadFontBytes } from './__tests__/harness';

const FIXED_DATE = new Date('2026-01-01T00:00:00Z');
const fonts = loadFontBytes();
const box6x9 = contentBox({ trim: getTrim('6x9'), pageCount: 120, pageNumber: 1, bleed: false });
const box85x11 = contentBox({ trim: getTrim('8.5x11'), pageCount: 120, pageNumber: 2, bleed: false });
const hard = generateSudoku({ difficulty: 'hard', seed: 12 });

async function draw(result: SudokuResult, options: SudokuDrawOptions, box: Box = box6x9, trim = '6x9') {
  const doc = await createDocument({ title: 'T', author: 'A', creationDate: FIXED_DATE, fonts, record: true });
  const page = addPage(doc, { trim: getTrim(trim), bleed: false });
  const outcome = drawSudoku(page, box, result, options);
  return { doc, page, outcome };
}

const texts = (elements: DrawnElement[]) => elements.filter((e) => e.kind === 'text');
const paths = (elements: DrawnElement[]) => elements.filter((e) => e.kind === 'path');

describe('drawSudoku', () => {
  it('draws each given once, centred in its cell, and leaves the rest empty', async () => {
    const { page, outcome } = await draw(hard, { mode: 'puzzle', puzzleNumber: 3 });
    if (!outcome.ok) throw new Error(outcome.error);
    const { grid, cell } = outcome.layout;
    const digits = texts(page.elements).slice(1);
    const givens = hard.puzzle.flatMap((d, i) => (d ? [{ d, i }] : []));
    expect(digits).toHaveLength(givens.length);
    digits.forEach((e, k) => {
      const { d, i } = givens[k]!;
      expect(e.text).toBe(String(d));
      expect(e.font).toBe(SUDOKU_STYLES.standard.fonts.givens);
      expect(e.bbox.x + e.bbox.width / 2).toBeCloseTo(grid.x + ((i % 9) + 0.5) * cell, 6);
    });
    expect(elementProblems(page.elements, box6x9)).toEqual([]);
  });

  it('heads the page with the number, title and difficulty', async () => {
    const { page } = await draw(hard, { mode: 'puzzle', puzzleNumber: 3, difficultyLabel: 'Hard' });
    expect(texts(page.elements)[0]).toMatchObject({ text: 'Puzzle 3 · Hard', font: SUDOKU_STYLES.standard.fonts.heading });
    const answer = await draw(hard, { mode: 'answer', puzzleNumber: 3, difficultyLabel: 'Hard' });
    expect(texts(answer.page.elements)[0]!.text).toBe('Solution 3 · Hard');
  });

  it('uses tabular figures: every digit in a font is the same width', async () => {
    const { page } = await draw(hard, { mode: 'answer' });
    const digits = texts(page.elements).slice(1);
    for (const font of new Set(digits.map((e) => e.font))) {
      const widths = new Set(digits.filter((e) => e.font === font).map((e) => e.bbox.width.toFixed(9)));
      expect(widths.size, font).toBe(1);
    }
  });

  it('answer mode: givens in bold black, filled-in digits regular in the 60% shade', async () => {
    const { page } = await draw(hard, { mode: 'answer', puzzleNumber: 3 });
    const digits = texts(page.elements).slice(1);
    expect(digits).toHaveLength(81);
    digits.forEach((e, i) => {
      expect(e.text).toBe(String(hard.solution[i]));
      if (hard.puzzle[i]) {
        expect(e).toMatchObject({ font: SUDOKU_STYLES.standard.fonts.answerGivens, shade: SHADES.black });
        expect(e.role).toBeUndefined();
      } else {
        expect(e).toMatchObject({ font: SUDOKU_STYLES.standard.fonts.answers, shade: ANSWER_SHADE, role: 'answer' });
      }
    });
    expect(elementProblems(page.elements, box6x9)).toEqual([]);
  });

  it('draws thin cell lines and thick box lines edge to edge inside a thick frame, so corners close', async () => {
    const { page, outcome } = await draw(hard, { mode: 'puzzle' });
    if (!outcome.ok) throw new Error(outcome.error);
    const { grid } = outcome.layout;
    const style = SUDOKU_STYLES.standard;
    const lines = paths(page.elements);
    const width = (e: DrawnElement) => (e.kind === 'path' ? e.stroke!.width : 0);
    const thin = lines.filter((e) => width(e) === style.thinLine);
    const thick = lines.filter((e) => width(e) === style.thickLine);
    expect(thin).toHaveLength(12);
    expect(thick).toHaveLength(5); // 2 + 2 box lines and the frame
    expect(style.thinLine).toBeGreaterThanOrEqual(INTERIOR.minLineWidthPt);
    expect(style.thickLine).toBeGreaterThan(style.thinLine);
    for (const e of [...thin, ...thick.slice(0, 4)]) {
      const across = e.bbox.width > e.bbox.height;
      const pad = width(e) / 2; // the recorded box adds half the stroke all round
      // Each line runs from frame centre to frame centre: its butt ends sit inside the frame stroke.
      const ends = across ? [e.bbox.x + pad, e.bbox.x + e.bbox.width - pad] : [e.bbox.y + pad, e.bbox.y + e.bbox.height - pad];
      const want = across ? [grid.x, grid.x + grid.width] : [grid.y, grid.y + grid.height];
      expect(ends[0]).toBeCloseTo(want[0]!, 9);
      expect(ends[1]).toBeCloseTo(want[1]!, 9);
    }
    // The frame is drawn last, over every line end.
    expect(lines.at(-1)!.bbox).toEqual({
      x: grid.x - style.thickLine / 2,
      y: grid.y - style.thickLine / 2,
      width: grid.width + style.thickLine,
      height: grid.height + style.thickLine,
    });
  });

  it('large print: Atkinson Hyperlegible only, digits and heading at 16 pt or more, bold heading', async () => {
    for (const mode of ['puzzle', 'answer'] as const) {
      const { page, outcome } = await draw(hard, { mode, largePrint: true, puzzleNumber: 1 }, box85x11, '8.5x11');
      if (!outcome.ok) throw new Error(outcome.error);
      expect(outcome.layout.digitSize).toBeGreaterThanOrEqual(16);
      expect(texts(page.elements).every((e) => e.font.startsWith('atkinson'))).toBe(true);
      expect(texts(page.elements)[0]!.font).toBe('atkinson-bold');
      expect(elementProblems(page.elements, box85x11, { largePrint: true })).toEqual([]);
    }
  });

  it('refuses a box too small for the minimum digit size, naming the size, and draws nothing', async () => {
    const small = { ...box6x9, width: 60, height: 80 };
    const { page, outcome } = await draw(hard, { mode: 'puzzle' }, small);
    expect(outcome).toEqual({ ok: false, code: 'doesnt-fit', error: expect.stringMatching(/digits would be [\d.]+\u00A0pt, under the 8\u00A0pt minimum/) });
    expect(page.elements).toEqual([]);
  });

  it('gives the same bytes for the same input', async () => {
    const a = await draw(hard, { mode: 'answer', puzzleNumber: 2 });
    const b = await draw(hard, { mode: 'answer', puzzleNumber: 2 });
    expect(await a.doc.save()).toEqual(await b.doc.save());
    const pdf = await inspectPdf(await a.doc.save());
    expect(pdf.fonts.every((f) => f.subset && f.fontFile)).toBe(true);
  });
});

describe('fitSudoku', () => {
  it('agrees with the renderer: same layout, or the same refusal', async () => {
    const boxes: [Box, string][] = [
      [box6x9, '6x9'],
      [box85x11, '8.5x11'],
      [{ ...box6x9, height: box6x9.height / 2 }, '6x9'],
      [{ ...box6x9, width: 100, height: 120 }, '6x9'],
    ];
    for (const [box, trim] of boxes) {
      for (const options of [{ mode: 'puzzle' as const }, { mode: 'answer' as const, largePrint: true, puzzleNumber: 4 }]) {
        const { outcome } = await draw(hard, options, box, trim);
        expect(fitSudoku(box, options)).toEqual(outcome);
      }
    }
  });

  it('fits two hard puzzles per 6 × 9 page above the minimum digit size', () => {
    const half = { ...box6x9, height: box6x9.height / 2 };
    const fit = fitSudoku(half, { mode: 'puzzle', puzzleNumber: 12, difficultyLabel: 'Hard' });
    expect(fit.ok && fit.layout.digitSize).toBeGreaterThanOrEqual(SUDOKU_STYLES.standard.minDigitSize);
  });
});
