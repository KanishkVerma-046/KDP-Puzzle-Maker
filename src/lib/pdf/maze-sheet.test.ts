import { describe, expect, it } from 'vitest';
import {
  addPageOfSize,
  createDocument,
  creditDefault,
  drawMaze,
  drawMazeSheet,
  exportPrintable,
  fitMazeSheet,
  MAZE_STYLES,
  PdfFitError,
  printableLayout,
  renderPrintable,
  SHEET_COUNTS,
  type Box,
  type DrawnElement,
  type MazeSheetOptions,
  type SheetCount,
} from '@lib/pdf';
import { generateMaze, type MazeEndpoints, type MazeResult } from '@lib/puzzles';
import { elementProblems, inspectPdf, loadFontBytes, pdfProblems } from './__tests__/harness';

const FIXED_DATE = new Date('2026-01-01T00:00:00Z');
const fonts = loadFontBytes();
const KIDS = 0.4;
const ADULTS = 0.15;

const mazes = (cols: number, rows: number, endpoints: MazeEndpoints = 'corners', algorithm: 'backtracker' | 'wilson' | 'prim' = 'wilson') =>
  [1, 2, 3, 4, 5, 6].map((seed) => generateMaze({ cols, rows, algorithm, endpoints, seed }));

const texts = (elements: readonly DrawnElement[]) => elements.filter((e) => e.kind === 'text');
const disjoint = (a: Box, b: Box) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
const inside = (inner: Box, outer: Box, slack = 1e-6) =>
  inner.x >= outer.x - slack && inner.y >= outer.y - slack && inner.x + inner.width <= outer.x + outer.width + slack && inner.y + inner.height <= outer.y + outer.height + slack;

type Common = Omit<MazeSheetOptions, 'count' | 'mode' | 'spec' | 'exitSides'>;

/** Fit check for page 1 or 2 of a printable sheet, as the maker runs it before the mazes exist. */
function fitPage(pageSize: string, count: SheetCount, spec: MazeSheetOptions['spec'], mode: 'puzzle' | 'answer', common: Common) {
  const { box } = printableLayout(pageSize, { page: mode === 'answer' ? 2 : 1, credit: creditDefault(pageSize), largePrint: common.largePrint ?? false });
  return fitMazeSheet(box, { count, mode, spec, ...common });
}

async function render(pageSize: string, results: readonly MazeResult[], minCellSizeIn: number, largePrint = false) {
  const doc = await createDocument({ title: 'T', author: 'A', creationDate: FIXED_DATE, fonts, record: true });
  return renderPrintable(doc, { kind: 'maze', results, minCellSizeIn, difficultyLabel: 'Easy', pageSize, includeAnswerPage: true, largePrint, title: 'Maze' });
}

describe('maze sheets', () => {
  it('draws one maze exactly as the single maze page', async () => {
    const box = printableLayout('letter', { page: 1, credit: true, largePrint: false }).box;
    const [maze] = mazes(12, 15);
    for (const mode of ['puzzle', 'answer'] as const) {
      const doc = await createDocument({ title: 'T', author: 'A', creationDate: FIXED_DATE, fonts, record: true });
      const sheet = addPageOfSize(doc, { width: 612, height: 792 });
      const single = addPageOfSize(doc, { width: 612, height: 792 });
      drawMazeSheet(sheet, box, [maze!], { mode, minCellSizeIn: KIDS, title: 'Maze', difficultyLabel: 'Easy' });
      drawMaze(single, box, maze!, { mode, minCellSizeIn: KIDS, title: 'Maze', difficultyLabel: 'Easy' });
      expect(sheet.elements).toEqual(single.elements);
      expect(texts(single.elements)[0]!.text).toBe(mode === 'answer' ? 'Maze: solution · Easy' : 'Maze · Easy');
    }
  });

  it('refuses counts other than 1, 2, 4 and 6', async () => {
    const doc = await createDocument({ title: 'T', author: 'A', creationDate: FIXED_DATE, fonts, record: true });
    const page = addPageOfSize(doc, { width: 612, height: 792 });
    expect(() => drawMazeSheet(page, { x: 36, y: 36, width: 540, height: 720 }, mazes(8, 8).slice(0, 3), { mode: 'puzzle', minCellSizeIn: ADULTS })).toThrow(/1, 2, 4, 6/);
  });

  it('gives the largest maze per count, and it fits on both pages while one more column or row does not', () => {
    for (const [pageSize, minCellSizeIn, endpoints] of [
      ['letter', KIDS, 'corners'],
      ['letter', ADULTS, 'farthest'],
      ['a4', ADULTS, 'corners'],
      ['6x9', KIDS, 'farthest'],
    ] as const) {
      for (const count of SHEET_COUNTS) {
        const common = { minCellSizeIn, title: 'Maze', difficultyLabel: 'Medium' };
        const probe = fitPage(pageSize, count, { cols: 2, rows: 2, endpoints }, 'puzzle', common);
        const largest = probe.largest;
        if (!largest) continue;
        for (const mode of ['puzzle', 'answer'] as const) {
          expect(fitPage(pageSize, count, { ...largest, endpoints }, mode, common).ok, `${pageSize} ${count} ${mode}`).toBe(true);
          expect(fitPage(pageSize, count, { ...largest, cols: largest.cols + 1, endpoints }, 'puzzle', common).ok).toBe(false);
          expect(fitPage(pageSize, count, { ...largest, rows: largest.rows + 1, endpoints }, 'puzzle', common).ok).toBe(false);
        }
      }
    }
  });

  it('sets 2 mazes side by side in tall cells, 4 and 6 in two columns', () => {
    const { box } = printableLayout('letter', { page: 1, credit: true, largePrint: false });
    for (const count of [2, 4, 6] as const) {
      const fit = fitMazeSheet(box, { count, mode: 'puzzle', spec: { cols: 2, rows: 2, endpoints: 'corners' }, minCellSizeIn: KIDS });
      if (!fit.ok) throw new Error(fit.error);
      expect(new Set(fit.layout.puzzles.map((p) => p.bounds.x)).size).toBe(2);
    }
    // A kids' 2-up sheet holds portrait mazes, as the presets are.
    const two = fitMazeSheet(box, { count: 2, mode: 'puzzle', spec: { cols: 2, rows: 2, endpoints: 'corners' }, minCellSizeIn: KIDS }).largest!;
    expect(two.rows).toBeGreaterThan(two.cols);
  });

  it('says what to change when a maze is too big for the sheet', () => {
    const fit = fitPage('letter', 4, { cols: 30, rows: 30, endpoints: 'corners' }, 'puzzle', { minCellSizeIn: KIDS });
    expect(fit.ok).toBe(false);
    if (!fit.ok) expect(fit.error).toMatch(/Use at most \d+ columns and \d+ rows, or fewer mazes per page\./);
  });

  describe.each([
    ['letter', KIDS, 'corners', 'backtracker'],
    ['letter', ADULTS, 'farthest', 'wilson'],
    ['a4', ADULTS, 'corners', 'prim'],
    ['6x9', ADULTS, 'farthest', 'wilson'],
  ] as const)('%s, %s in cells, %s', (pageSize, minCellSizeIn, endpoints, algorithm) => {
    it.each(SHEET_COUNTS.filter((n) => n > 1))('%i per page: passes the harness and mirrors the puzzle page on the answer page', async (count) => {
      const largest = fitPage(pageSize, count, { cols: 2, rows: 2, endpoints }, 'puzzle', { minCellSizeIn, title: 'Maze', difficultyLabel: 'Easy' }).largest;
      if (!largest || largest.cols < 4 || largest.rows < 4) {
        await expect(render(pageSize, mazes(4, 4, endpoints, algorithm).slice(0, count), minCellSizeIn)).rejects.toBeInstanceOf(PdfFitError);
        return;
      }
      const results = mazes(largest.cols, largest.rows, endpoints, algorithm).slice(0, count);
      const pages = await render(pageSize, results, minCellSizeIn);
      for (const { page, content } of pages) expect(elementProblems(page.elements, content)).toEqual([]);
      const [puzzle, answer] = pages.map((p) => p.page.elements);

      expect(texts(puzzle!)[0]!.text).toBe('Maze · Easy');
      expect(texts(answer!)[0]!.text).toBe('Maze: solution · Easy');
      const labels = (els: readonly DrawnElement[]) => texts(els).filter((e) => e.text.startsWith('Puzzle '));
      expect(labels(puzzle!).map((e) => e.text)).toEqual(Array.from({ length: count }, (_, i) => `Puzzle ${i + 1}`));

      // The answer page is the puzzle page plus one grey path per maze: every other element
      // (labels, walls, Start and Finish) in the same place, shifted only by a KDP trim's gutter.
      const dx = (labels(answer!)[0]!.bbox.x - labels(puzzle!)[0]!.bbox.x);
      if (pageSize !== '6x9') expect(dx).toBe(0);
      const shift = (e: DrawnElement) => ({ ...e, bbox: { ...e.bbox, x: Math.round((e.bbox.x - dx) * 1e6) / 1e6 } });
      const same = (e: DrawnElement) => ({ ...e, bbox: { ...e.bbox, x: Math.round(e.bbox.x * 1e6) / 1e6 } });
      const body = (els: readonly DrawnElement[]) => els.filter((e) => e.role !== 'answer' && !(e.kind === 'text' && /^Maze/.test(e.text)));
      expect(body(answer!).map(shift)).toEqual(body(puzzle!).map(same));
      expect(answer!.filter((e) => e.role === 'answer')).toHaveLength(count);
      expect(puzzle!.filter((e) => e.role === 'answer')).toHaveLength(0);
    });
  });

  it('lays several mazes out at one cell size, apart, each under its label, with its markers inside its cell', () => {
    for (const [pageSize, count, minCellSizeIn] of [
      ['letter', 6, ADULTS],
      ['letter', 2, KIDS],
      ['a4', 4, ADULTS],
    ] as const) {
      const { box } = printableLayout(pageSize, { page: 1, credit: true, largePrint: false });
      const probe = fitMazeSheet(box, { count, mode: 'puzzle', spec: { cols: 2, rows: 2, endpoints: 'farthest' }, minCellSizeIn, title: 'Maze' });
      const { cols, rows } = probe.largest!;
      const results = mazes(cols, rows, 'farthest').slice(0, count);
      const fit = fitMazeSheet(box, { count, mode: 'puzzle', spec: { cols, rows, endpoints: 'farthest' }, exitSides: results.map((m) => m.openings[1].side), minCellSizeIn, title: 'Maze' });
      if (!fit.ok) throw new Error(fit.error);
      const { heading, puzzles } = fit.layout;
      const cells = puzzles.map((p) => p.cell);
      expect(Math.max(...cells) - Math.min(...cells)).toBeLessThan(1e-9);
      puzzles.forEach((a, i) => puzzles.slice(i + 1).forEach((b) => expect(disjoint(a.block!, b.block!)).toBe(true)));
      for (const p of puzzles) {
        expect(p.heading!.size).toBe(MAZE_STYLES.standard.label.size);
        expect(p.heading!.baseline).toBeGreaterThan(p.block!.y + p.block!.height);
        expect(inside(p.block!, p.bounds)).toBe(true);
        expect(p.cell).toBeGreaterThanOrEqual(minCellSizeIn * 72 - 1e-9);
      }
      expect(Math.max(...puzzles.map((p) => p.heading!.baseline))).toBeLessThan(heading!.baseline);
      expect(Math.min(...puzzles.map((p) => p.block!.y))).toBeGreaterThanOrEqual(box.y - 1e-9);
    }
  });

  it('makes byte-identical, valid PDFs for every count', async () => {
    for (const count of SHEET_COUNTS) {
      const input = {
        kind: 'maze' as const,
        results: mazes(8, 8).slice(0, count),
        minCellSizeIn: ADULTS,
        difficultyLabel: 'Easy',
        pageSize: 'letter',
        includeAnswerPage: true,
        largePrint: false,
        title: 'Maze',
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
