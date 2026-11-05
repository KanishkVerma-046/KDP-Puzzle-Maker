import { describe, expect, it } from 'vitest';
import {
  addPageOfSize,
  BLANK_SUDOKU_SHEET_COUNTS,
  createDocument,
  drawBlankSudokuSheet,
  creditDefault,
  drawSudoku,
  drawSudokuSheet,
  exportPrintable,
  fitSudokuSheet,
  PdfFitError,
  printableLayout,
  renderPrintable,
  SUDOKU_SHEET_COUNTS,
  SUDOKU_STYLES,
  sudokuPackSheets,
  type Box,
  type DrawnElement,
  type SudokuSheetCount,
} from '@lib/pdf';
import { generateSudoku } from '@lib/puzzles';
import { elementProblems, inspectPdf, loadFontBytes, pdfProblems } from './__tests__/harness';

const FIXED_DATE = new Date('2026-01-01T00:00:00Z');
const fonts = loadFontBytes();
/** Letter and A4 for home printing, and the four common KDP trims. */
const PAGE_SIZES = ['letter', 'a4', '8.5x11', '8x10', '6x9', '5x8'] as const;
const results = [1, 2, 3, 4, 5, 6].map((seed) => generateSudoku({ difficulty: 'medium', seed }));

const texts = (elements: readonly DrawnElement[]) => elements.filter((e) => e.kind === 'text');
const digits = (elements: readonly DrawnElement[]) => texts(elements).filter((e) => /^[1-9]$/.test(e.text));

/** Whether both pages of a sheet fit, as the maker checks before offering a count. */
function fits(pageSize: string, count: SudokuSheetCount, largePrint: boolean): boolean {
  const credit = creditDefault(pageSize);
  return (['puzzle', 'answer'] as const).every((mode, i) => {
    const { box } = printableLayout(pageSize, { page: (i + 1) as 1 | 2, credit, largePrint });
    return fitSudokuSheet(box, { count, mode, largePrint, title: 'Sudoku', difficultyLabel: 'Medium' }).ok;
  });
}

async function render(pageSize: string, count: SudokuSheetCount, largePrint: boolean) {
  const doc = await createDocument({ title: 'T', author: 'A', creationDate: FIXED_DATE, fonts, record: true });
  const pages = renderPrintable(doc, {
    kind: 'sudoku',
    results: results.slice(0, count),
    difficultyLabel: 'Medium',
    pageSize,
    includeAnswerPage: true,
    largePrint,
    title: 'Sudoku',
  });
  return { doc, pages };
}

const disjoint = (a: Box, b: Box) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;

describe('sudoku sheets', () => {
  it('draws one puzzle exactly as the single sudoku page', async () => {
    const box = printableLayout('letter', { page: 1, credit: true, largePrint: false }).box;
    for (const mode of ['puzzle', 'answer'] as const) {
      const doc = await createDocument({ title: 'T', author: 'A', creationDate: FIXED_DATE, fonts, record: true });
      const sheet = addPageOfSize(doc, { width: 612, height: 792 });
      const single = addPageOfSize(doc, { width: 612, height: 792 });
      drawSudokuSheet(sheet, box, results.slice(0, 1), { mode, title: 'Sudoku', difficultyLabel: 'Hard' });
      drawSudoku(single, box, results[0]!, { mode, title: 'Sudoku', difficultyLabel: 'Hard' });
      expect(sheet.elements).toEqual(single.elements);
    }
  });

  it('refuses counts other than 1, 2, 3, 4 and 6', async () => {
    const doc = await createDocument({ title: 'T', author: 'A', creationDate: FIXED_DATE, fonts, record: true });
    const page = addPageOfSize(doc, { width: 612, height: 792 });
    expect(() => drawSudokuSheet(page, { x: 36, y: 36, width: 540, height: 720 }, results.slice(0, 5), { mode: 'puzzle' })).toThrow(/1, 2, 3, 4, 6/);
  });

  it('fits these counts per page size (both pages, title and difficulty, default credit line)', () => {
    const table = Object.fromEntries(
      PAGE_SIZES.map((size) => [
        size,
        {
          standard: SUDOKU_SHEET_COUNTS.filter((n) => fits(size, n, false)),
          largePrint: SUDOKU_SHEET_COUNTS.filter((n) => fits(size, n, true)),
        },
      ]),
    );
    expect(table).toEqual({
      letter: { standard: [1, 2, 4, 6], largePrint: [1, 2, 4] },
      a4: { standard: [1, 2, 4, 6], largePrint: [1, 2, 4] },
      '8.5x11': { standard: [1, 2, 4, 6], largePrint: [1, 2, 4] },
      '8x10': { standard: [1, 2, 4, 6], largePrint: [1, 2] },
      '6x9': { standard: [1, 2, 4, 6], largePrint: [1] },
      '5x8': { standard: [1, 2, 4], largePrint: [1] },
    });
  });

  describe.each(PAGE_SIZES)('%s', (pageSize) => {
    it.each(SUDOKU_SHEET_COUNTS.flatMap((count) => [false, true].map((largePrint) => ({ count, largePrint }))))(
      '$count per page, large print $largePrint: passes the harness, or refuses with a reason',
      async ({ count, largePrint }) => {
        if (!fits(pageSize, count, largePrint)) {
          await expect(render(pageSize, count, largePrint)).rejects.toBeInstanceOf(PdfFitError);
          return;
        }
        const { pages } = await render(pageSize, count, largePrint);
        expect(pages).toHaveLength(2);
        for (const { page, content } of pages) expect(elementProblems(page.elements, content, { largePrint })).toEqual([]);

        const [puzzle, answer] = pages.map((p) => p.page.elements);
        const givens = results.slice(0, count).reduce((n, r) => n + r.puzzle.filter(Boolean).length, 0);
        expect(digits(puzzle!)).toHaveLength(givens);
        expect(digits(answer!)).toHaveLength(81 * count);
        expect(digits(answer!).filter((e) => e.role === 'answer')).toHaveLength(81 * count - givens);

        const heading = texts(puzzle!)[0]!;
        expect(heading.text).toBe('Sudoku · Medium');
        expect(texts(answer!)[0]!.text).toBe('Sudoku: solution · Medium');
        if (count > 1) {
          const labels = (els: readonly DrawnElement[]) => texts(els).filter((e) => e.text.startsWith('Puzzle ')).map((e) => e.text);
          const expected = Array.from({ length: count }, (_, i) => `Puzzle ${i + 1}`);
          expect(labels(puzzle!)).toEqual(expected);
          expect(labels(answer!)).toEqual(expected);
        }
      },
    );
  });

  it('lays several puzzles out at one size, apart, each under its label, centred below the heading', () => {
    for (const [pageSize, count, largePrint] of [
      ['letter', 6, false],
      ['a4', 4, true],
      ['6x9', 2, false],
    ] as const) {
      const { box } = printableLayout(pageSize, { page: 1, credit: true, largePrint });
      const fit = fitSudokuSheet(box, { count, mode: 'puzzle', largePrint, title: 'Sudoku', difficultyLabel: 'Hard' });
      if (!fit.ok) throw new Error(fit.error);
      const { heading, puzzles } = fit.layout;
      const style = largePrint ? SUDOKU_STYLES.largePrint : SUDOKU_STYLES.standard;
      expect(heading!.size).toBe(style.heading.size);
      const cells = puzzles.map((p) => p.cell);
      expect(Math.max(...cells) - Math.min(...cells)).toBeLessThan(1e-9);
      const outer = puzzles.map((p) => {
        const half = p.style.thickLine / 2;
        return { x: p.grid.x - half, y: p.grid.y - half, width: p.grid.width + 2 * half, height: p.grid.height + 2 * half };
      });
      outer.forEach((a, i) => outer.slice(i + 1).forEach((b) => expect(disjoint(a, b)).toBe(true)));
      for (const p of puzzles) {
        expect(p.heading!.size).toBe(style.label.size);
        expect(p.heading!.baseline).toBeGreaterThan(p.grid.y + p.grid.height);
        expect(p.digitSize).toBeGreaterThanOrEqual(style.minDigitSize);
      }
      // Below the heading, inside the box.
      expect(Math.max(...puzzles.map((p) => p.heading!.baseline))).toBeLessThan(heading!.baseline - style.heading.size * 0.75);
      expect(Math.min(...outer.map((o) => o.y))).toBeGreaterThanOrEqual(box.y - 1e-9);
    }
  });

  it('mirrors the puzzle page on the answer page: same grids in the same places, same labels', async () => {
    for (const [pageSize, count, largePrint] of [
      ['letter', 4, false],
      ['letter', 6, false],
      ['a4', 4, true],
      ['6x9', 2, false],
    ] as const) {
      const credit = creditDefault(pageSize);
      const [puzzle, answer] = (['puzzle', 'answer'] as const).map((mode, i) => {
        const { box } = printableLayout(pageSize, { page: (i + 1) as 1 | 2, credit, largePrint });
        const fit = fitSudokuSheet(box, { count, mode, largePrint, title: 'Sudoku', difficultyLabel: 'Hard' });
        if (!fit.ok) throw new Error(fit.error);
        return fit.layout;
      });
      // Home sizes have the same box on both pages; a KDP trim's answer page (an even page) may shift sideways.
      const dx = answer!.puzzles[0]!.grid.x - puzzle!.puzzles[0]!.grid.x;
      if (pageSize !== '6x9') expect(dx).toBe(0);
      puzzle!.puzzles.forEach((p, k) => {
        const a = answer!.puzzles[k]!;
        expect({ ...a.grid, x: a.grid.x - dx }).toEqual(p.grid);
        expect(a.cell).toBe(p.cell);
        expect(a.digitSize).toBe(p.digitSize);
        expect({ ...a.heading!, x: a.heading!.x - dx }).toEqual(p.heading);
      });
      expect(answer!.heading!.text).toBe('Sudoku: solution · Hard');
    }

    // In the PDF: each "Puzzle N" label has the same font and size on both pages.
    const { pages } = await render('letter', 6, false);
    const labels = pages.map(({ page }) => texts(page.elements).filter((e) => e.text.startsWith('Puzzle ')));
    expect(labels[1]!.map(({ text, font, size, bbox }) => ({ text, font, size, bbox }))).toEqual(labels[0]!.map(({ text, font, size, bbox }) => ({ text, font, size, bbox })));
    expect(new Set(labels[0]!.map((e) => `${e.font} ${e.size}`))).toEqual(new Set([`${SUDOKU_STYLES.standard.fonts.heading} ${SUDOKU_STYLES.standard.label.size}`]));
  });

  it('makes byte-identical, valid PDFs for every count', async () => {
    for (const count of SUDOKU_SHEET_COUNTS) {
      const input = {
        kind: 'sudoku' as const,
        results: results.slice(0, count),
        difficultyLabel: 'Medium',
        pageSize: 'letter',
        includeAnswerPage: true,
        largePrint: false,
        title: 'Sudoku',
        fonts,
        creationDate: FIXED_DATE,
      };
      const a = await exportPrintable(input);
      const b = await exportPrintable(input);
      expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
      expect(pdfProblems(await inspectPdf(a), [{ width: 612, height: 792 }, { width: 612, height: 792 }])).toEqual([]);
    }
  });
});

/** The outer square of each grid on a page: its frame (a square stroke of 2 pt or more, wider than 50 pt). */
const frames = (elements: readonly DrawnElement[]) =>
  elements.filter((e) => e.kind === 'path' && e.stroke && e.stroke.width >= SUDOKU_STYLES.standard.thickLine && Math.abs(e.bbox.width - e.bbox.height) < 1e-6 && e.bbox.width > 50);

/** The side of one grid on a blank sheet of `count`. */
function blankGridSide(box: Box, count: (typeof BLANK_SUDOKU_SHEET_COUNTS)[number]): number {
  const fit = fitSudokuSheet(box, { count, mode: 'puzzle', title: 'Blank sudoku grids', unlabelled: true });
  if (!fit.ok) throw new Error(fit.error);
  return fit.layout.puzzles[0]!.grid.width;
}

describe('blank sudoku sheets (T20)', () => {
  describe.each(['letter', 'a4'] as const)('%s', (pageSize) => {
    it.each(BLANK_SUDOKU_SHEET_COUNTS)('%i per page: empty grids under the title line, thick and thin lines, guards pass', async (count) => {
      const doc = await createDocument({ title: 'T', author: 'A', creationDate: FIXED_DATE, fonts, record: true });
      const layout = printableLayout(pageSize, { page: 1, credit: true, largePrint: false });
      const page = addPageOfSize(doc, layout.size);
      const fit = drawBlankSudokuSheet(page, layout.box, { count, title: 'Blank sudoku grids' });
      expect(fit.ok).toBe(true);
      expect(elementProblems(page.elements, layout.box, { largePrint: false })).toEqual([]);
      // One title line, no digits, no labels.
      expect(texts(page.elements).map((e) => e.text)).toEqual(['Blank sudoku grids']);
      expect(digits(page.elements)).toEqual([]);
      // Per grid: 6 thin lines and 2 thick box lines each way, then the frame; nothing under 0.75 pt.
      const strokes = page.elements.flatMap((e) => (e.kind === 'path' && e.stroke ? [e.stroke.width] : []));
      expect(strokes.filter((w) => w === SUDOKU_STYLES.standard.thinLine)).toHaveLength(12 * count);
      expect(strokes.filter((w) => w === SUDOKU_STYLES.standard.thickLine)).toHaveLength(5 * count);
      expect(Math.min(...strokes)).toBeGreaterThanOrEqual(0.75);
      expect(frames(page.elements)).toHaveLength(count);
      if (!fit.ok) return;
      const sides = fit.layout.puzzles.map((p) => p.grid.width);
      expect(Math.max(...sides) - Math.min(...sides)).toBeLessThan(1e-9);
      // One grid is the ordinary page, its title in its own layout; several have no labels.
      const own = fit.layout.puzzles.map((p) => p.heading?.text ?? null);
      expect(own).toEqual(count === 1 ? ['Blank sudoku grids'] : own.map(() => null));
    });
  });

  it('gives fewer grids more room: each count draws smaller grids than the one before', () => {
    const { box } = printableLayout('letter', { page: 1, credit: true, largePrint: false });
    const sides = BLANK_SUDOKU_SHEET_COUNTS.map((count) => blankGridSide(box, count));
    for (let i = 1; i < sides.length; i++) expect(sides[i]!).toBeLessThan(sides[i - 1]!);
  });
});

describe('pack sheets (T20)', () => {
  it('number on across sheets, name a shared level in the heading and a mixed one on each label', () => {
    const levels = ['Easy', 'Easy', 'Easy', 'Easy', 'Hard', 'Hard', 'Expert', 'Expert'];
    expect(sudokuPackSheets(levels, 4, { numbered: true })).toEqual([
      { puzzles: [0, 1, 2, 3], labels: { firstNumber: 1, numbered: true, difficultyLabel: 'Easy' } },
      { puzzles: [4, 5, 6, 7], labels: { firstNumber: 5, numbered: true, puzzleLabels: ['Hard', 'Hard', 'Expert', 'Expert'] } },
    ]);
    expect(sudokuPackSheets(['Easy'], 1, { numbered: false })[0]!.labels).toEqual({ firstNumber: 1, numbered: false, difficultyLabel: 'Easy' });
    expect(() => sudokuPackSheets(levels, 6, { numbered: true })).toThrow(/whole number of sheets/);
  });

  it('draws the labels it is given on both pages: run-on numbers, a level on each label, numbered single pages', async () => {
    const doc = await createDocument({ title: 'T', author: 'A', creationDate: FIXED_DATE, fonts, record: true });
    const { box } = printableLayout('letter', { page: 1, credit: true, largePrint: false });
    for (const mode of ['puzzle', 'answer'] as const) {
      const page = addPageOfSize(doc, { width: 612, height: 792 });
      drawSudokuSheet(page, box, results.slice(0, 4), { mode, title: 'Sudoku', firstNumber: 5, puzzleLabels: ['Hard', 'Hard', 'Expert', 'Expert'] });
      expect(texts(page.elements).filter((e) => !/^[1-9]$/.test(e.text)).map((e) => e.text)).toEqual([
        mode === 'puzzle' ? 'Sudoku' : 'Sudoku: solution',
        'Puzzle 5 · Hard',
        'Puzzle 6 · Hard',
        'Puzzle 7 · Expert',
        'Puzzle 8 · Expert',
      ]);
      const single = addPageOfSize(doc, { width: 612, height: 792 });
      drawSudokuSheet(single, box, results.slice(0, 1), { mode, title: 'Sudoku', firstNumber: 3, numbered: true, difficultyLabel: 'Easy' });
      expect(texts(single.elements)[0]!.text).toBe(mode === 'puzzle' ? 'Puzzle 3: Sudoku · Easy' : 'Solution 3: Sudoku · Easy');
    }
  });

  it('puts three on a sheet two over one, the third centred, apart and inside the box', async () => {
    for (const pageSize of ['letter', 'a4'] as const) {
      const layout = printableLayout(pageSize, { page: 1, credit: true, largePrint: false });
      const { box } = layout;
      const fit = fitSudokuSheet(box, { count: 3, mode: 'puzzle', title: 'Sudoku sampler', puzzleLabels: ['Easy', 'Medium', 'Hard'] });
      if (!fit.ok) throw new Error(fit.error);
      const [a, b, c] = fit.layout.puzzles.map((p) => p.grid);
      expect(a!.y).toBeCloseTo(b!.y, 9);
      expect(c!.y + c!.height).toBeLessThan(a!.y);
      expect(c!.x + c!.width / 2).toBeCloseTo(box.x + box.width / 2, 6);
      expect(a!.width).toBeCloseTo(c!.width, 9);
      expect(c!.y).toBeGreaterThanOrEqual(box.y);
      const doc = await createDocument({ title: 'T', author: 'A', creationDate: FIXED_DATE, fonts, record: true });
      const page = addPageOfSize(doc, layout.size);
      drawSudokuSheet(page, box, results.slice(0, 3), { mode: 'answer', title: 'Sudoku sampler', puzzleLabels: ['Easy', 'Medium', 'Hard'] });
      expect(elementProblems(page.elements, box, { largePrint: false })).toEqual([]);
      expect(digits(page.elements)).toHaveLength(3 * 81);
    }
  });
});
