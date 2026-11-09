import { describe, expect, it } from 'vitest';
import {
  addPageOfSize,
  createDocument,
  creditDefault,
  drawAnswerThumbnail,
  drawSudoku,
  fitAnswerThumbnail,
  fitSudoku,
  fitSudokuSheet,
  printableLayout,
  renderPrintable,
  SMALL_CELL_SCALE,
  SUDOKU_STYLES,
  thumbnailBoxes,
  type DrawnElement,
  type SudokuSheetCount,
} from '@lib/pdf';
import { generateSudoku, SUDOKU_BOXES, type SmallSudokuSize } from '@lib/puzzles';
import { elementProblems, inspectPdf, loadFontBytes, pdfProblems } from './__tests__/harness';

/*
 * 4 × 4 and 6 × 6 sudoku on the page (T20b): sheets of 1, 2, 4 and 6 on Letter, A4 and the
 * four common trims, puzzle and answer pages, every harness guard; thick lines exactly on
 * the box boundaries; digits centred in their cells; thumbnails.
 */

const FIXED_DATE = new Date('2026-01-01T00:00:00Z');
const fonts = loadFontBytes();
const PAGE_SIZES = ['letter', 'a4', '8.5x11', '8x10', '6x9', '5x8'] as const;
const COUNTS: SudokuSheetCount[] = [1, 2, 4, 6];
const SIZES: SmallSudokuSize[] = [4, 6];
const made = Object.fromEntries(SIZES.map((size) => [size, [1, 2, 3, 4, 5, 6].map((seed) => generateSudoku({ size, difficulty: seed % 2 ? 'easy' : 'medium', seed }))])) as Record<
  SmallSudokuSize,
  ReturnType<typeof generateSudoku>[]
>;

const digitTexts = (elements: readonly DrawnElement[], n: number) =>
  elements.filter((e): e is Extract<DrawnElement, { kind: 'text' }> => e.kind === 'text' && new RegExp(`^[1-${n}]$`).test(e.text));
const lines = (elements: readonly DrawnElement[]) => elements.filter((e) => e.kind === 'path' && e.fill === undefined);

describe.each(SIZES.map((size) => [`${size} × ${size}`, size] as const))('%s sudoku pages', (_, size) => {
  const { boxRows, boxCols } = SUDOKU_BOXES[size];

  it.each(PAGE_SIZES)('sheets of 1, 2, 4 and 6 on %s pass every guard, puzzle and answer pages', async (pageSize) => {
    const doc = await createDocument({ title: 'T', author: 'A', creationDate: FIXED_DATE, fonts, record: true });
    const expected: { width: number; height: number }[] = [];
    const refused: string[] = [];
    for (const count of COUNTS) {
      for (const largePrint of [false, true]) {
        const options = { kind: 'sudoku' as const, results: made[size].slice(0, count), difficultyLabel: 'Easy', pageSize, includeAnswerPage: true, largePrint, title: `${size} × ${size} Sudoku` };
        // Check both pages first, as the maker does: a refused sheet adds no pages.
        const credit = creditDefault(pageSize);
        const misfit = (['puzzle', 'answer'] as const)
          .map((mode, i) => fitSudokuSheet(printableLayout(pageSize, { page: (i + 1) as 1 | 2, credit, largePrint }).box, { count, mode, largePrint, size, title: options.title, difficultyLabel: 'Easy' }))
          .find((f) => !f.ok);
        if (misfit && !misfit.ok) {
          refused.push(`${count}${largePrint ? ' LP' : ''}: ${misfit.error}`);
          continue;
        }
        const pages = renderPrintable(doc, options);
        for (const { page, box, content } of pages) {
          expected.push({ width: page.width, height: page.height });
          expect(elementProblems(page.elements, content, { largePrint }), `${pageSize} ${count}`).toEqual([]);
          expect(elementProblems(page.elements.filter((e) => e.role !== 'credit'), box, { largePrint }), `${pageSize} ${count}`).toEqual([]);
        }
        const [puzzle, answer] = pages;
        // Puzzle sheets show the givens only; answer sheets every cell, the filled-in ones grey.
        expect(digitTexts(puzzle!.page.elements, size)).toHaveLength(made[size].slice(0, count).reduce((n, r) => n + r.rating.clueCount, 0));
        expect(digitTexts(answer!.page.elements, size)).toHaveLength(count * size * size);
        expect(answer!.page.elements.filter((e) => e.role === 'answer')).toHaveLength(made[size].slice(0, count).reduce((n, r) => n + size * size - r.rating.clueCount, 0));
        // A sheet's answer page mirrors its puzzle page: the same lines in the same places in its box
        // (a trim's verso has its own margins). One puzzle centres under its own heading, which may differ.
        const placed = (p: (typeof pages)[number]) => lines(p.page.elements).map((e) => ({ x: e.bbox.x - p.box.x, y: e.bbox.y - p.box.y, width: e.bbox.width, height: e.bbox.height }));
        if (count > 1) expect(placed(answer!).map((b) => Object.values(b).map((v) => v.toFixed(6)))).toEqual(placed(puzzle!).map((b) => Object.values(b).map((v) => v.toFixed(6))));
      }
    }
    // Standard print always fits one to six on these pages; large print may refuse the busiest sheets on small trims.
    expect(refused.filter((r) => !r.includes('LP')), refused.join('\n')).toEqual([]);
    const pdf = await inspectPdf(await doc.save());
    expect(pdfProblems(pdf, expected)).toEqual([]);
  });

  it('draws thick lines exactly on the box boundaries, and digits centred in their cells', async () => {
    const doc = await createDocument({ title: 'T', author: 'A', creationDate: FIXED_DATE, fonts, record: true });
    const page = addPageOfSize(doc, { width: 612, height: 792 });
    const box = { x: 36, y: 36, width: 540, height: 720 };
    const result = made[size][0]!;
    const fit = drawSudoku(page, box, result, { mode: 'answer', title: 'Sudoku' });
    if (!fit.ok) throw new Error(fit.error);
    const { grid, cell, style } = fit.layout;
    expect(fit.layout.size).toBe(size);
    expect(cell).toBeCloseTo(Math.min(style.maxCell * SMALL_CELL_SCALE[size], (box.width - style.thickLine) / size), 9);
    const strokes = page.elements.filter((e): e is Extract<DrawnElement, { kind: 'path' }> => e.kind === 'path' && e.stroke !== undefined && e.fill === undefined);
    const thick = strokes.filter((e) => e.stroke!.width === style.thickLine);
    const thin = strokes.filter((e) => e.stroke!.width === style.thinLine);
    // Inner thick lines: columns every boxCols, rows every boxRows; the frame (one rect) last.
    const verticalX = (e: (typeof strokes)[number]) => (e.bbox.width <= style.thickLine + 1e-9 ? e.bbox.x + e.bbox.width / 2 : null);
    const thickX = thick.map(verticalX).filter((x): x is number => x !== null && x > grid.x + 1 && x < grid.x + grid.width - 1);
    const thickY = thick.filter((e) => verticalX(e) === null && e.bbox.height <= style.thickLine + 1e-9).map((e) => e.bbox.y + e.bbox.height / 2);
    const expectX = Array.from({ length: size / boxCols - 1 }, (_, k) => grid.x + (k + 1) * boxCols * cell);
    const expectY = Array.from({ length: size / boxRows - 1 }, (_, k) => grid.y + grid.height - (k + 1) * boxRows * cell);
    expect(thickX.sort((a, b) => a - b)).toEqual(expectX.map((x) => expect.closeTo(x, 6)));
    expect(thickY.sort((a, b) => b - a)).toEqual(expectY.map((y) => expect.closeTo(y, 6)));
    // Every other inner line is thin: (size − 1) per direction in all.
    expect(thin.length + thickX.length + thickY.length).toBe(2 * (size - 1));
    // Digits: one per cell, each centred horizontally in its column.
    const digits = digitTexts(page.elements, size);
    expect(digits).toHaveLength(size * size);
    digits.forEach((d, i) => {
      const centre = grid.x + ((i % size) + 0.5) * cell;
      expect(d.bbox.x + d.bbox.width / 2, `digit ${i}`).toBeCloseTo(centre, 0);
      const rowTop = grid.y + grid.height - Math.floor(i / size) * cell;
      expect(d.bbox.y).toBeGreaterThan(rowTop - cell);
      expect(d.bbox.y + d.bbox.height).toBeLessThan(rowTop);
      expect(d.size).toBeCloseTo(cell * style.digitRatio, 9);
    });
  });

  it('refuses a layout for another size, and the fit checks name the grid', () => {
    const box = { x: 0, y: 0, width: 60, height: 60 };
    const fit = fitSudoku(box, { mode: 'puzzle', size, largePrint: true });
    expect(fit.ok).toBe(false);
    if (!fit.ok) expect(fit.error).toMatch(new RegExp(`This ${size} × ${size} sudoku doesn’t fit in large print`));
  });

  it('draws answer thumbnails, 4 to 9 a page, on the trims', async () => {
    const doc = await createDocument({ title: 'T', author: 'A', creationDate: FIXED_DATE, fonts, record: true });
    for (const pageSize of ['8.5x11', '6x9', '5x8'] as const) {
      for (const count of [4, 6, 9]) {
        const page = addPageOfSize(doc, { width: 432, height: 648 });
        const area = { x: 36, y: 36, width: 360, height: 576 };
        const cells = thumbnailBoxes(area, count);
        cells.forEach((cellBox, i) => {
          const options = { label: `Puzzle ${i + 1}` };
          const expected = fitAnswerThumbnail('sudoku', cellBox, { size }, options);
          const drawn = drawAnswerThumbnail('sudoku', page, cellBox, made[size][i % 6]!, options);
          expect(drawn, `${pageSize} ${count}`).toEqual(expected);
          expect(drawn.ok).toBe(true);
          if (drawn.ok) expect(drawn.layout.size).toBe(size);
        });
        expect(elementProblems(page.elements, area, {})).toEqual([]);
      }
    }
  });

  it('keeps sheet cells as big as the 9 × 9 cap allows, scaled for the smaller grid', () => {
    const box = { x: 36, y: 36, width: 540, height: 720 };
    const fit = fitSudokuSheet(box, { count: 1, mode: 'puzzle', size });
    if (!fit.ok) throw new Error(fit.error);
    expect(fit.layout.puzzles[0]!.cell).toBe(SUDOKU_STYLES.standard.maxCell * SMALL_CELL_SCALE[size]);
  });
});
