import { describe, expect, it } from 'vitest';
import { ANSWER_SHADE, createDocument, fontMetrics, renderPrintable, type DrawnElement } from '@lib/pdf';
import { generateMaze, MAZE_MIN_CELL_IN, type MazeEndpoints } from '@lib/puzzles';
import { loadFontBytes } from '../pdf/__tests__/harness';
import { mazePage, type MazePageOptions } from './maze-page';

const fonts = loadFontBytes();
const mazes = (cols: number, rows: number, endpoints: MazeEndpoints) => [1, 2, 3, 4, 5, 6].map((seed) => generateMaze({ cols, rows, algorithm: 'wilson', endpoints, seed }));

/** What the PDF writer records for the same printable: its elements per page. */
async function pdfPages(results: ReturnType<typeof mazes>, options: Omit<MazePageOptions, 'mode'>) {
  const doc = await createDocument({ title: 'T', author: 'A', fonts, record: true, creationDate: new Date(0) });
  return renderPrintable(doc, {
    kind: 'maze',
    results,
    minCellSizeIn: options.minCellSizeIn,
    difficultyLabel: options.difficultyLabel,
    pageSize: options.pageSize,
    includeAnswerPage: true,
    largePrint: false,
    title: options.title,
    ...(options.credit !== null && { credit: options.credit }),
  });
}

const centre = (e: DrawnElement) => ({ x: e.bbox.x + e.bbox.width / 2, y: e.bbox.y + e.bbox.height / 2 });

describe('mazePage', () => {
  it.each([
    { count: 1, cols: 12, rows: 15, endpoints: 'corners', pageSize: 'letter', minCellSizeIn: MAZE_MIN_CELL_IN.kids, title: 'Maze', credit: null },
    { count: 2, cols: 6, rows: 16, endpoints: 'farthest', pageSize: 'a4', minCellSizeIn: MAZE_MIN_CELL_IN.kids, title: 'Kids maze', credit: true },
    { count: 4, cols: 18, rows: 20, endpoints: 'farthest', pageSize: 'letter', minCellSizeIn: MAZE_MIN_CELL_IN.adults, title: '', credit: null },
    { count: 6, cols: 15, rows: 6, endpoints: 'corners', pageSize: '6x9', minCellSizeIn: MAZE_MIN_CELL_IN.adults, title: 'Class 4B', credit: false },
  ] as const)('matches the PDF page for page: every wall, marker, label and path ($count on $pageSize)', async ({ count, cols, rows, endpoints, ...rest }) => {
    const results = mazes(cols, rows, endpoints).slice(0, count);
    const options = { ...rest, difficultyLabel: 'Easy' };
    const pages = await pdfPages(results, options);
    for (const [i, mode] of (['puzzle', 'answer'] as const).entries()) {
      const model = mazePage(results, { ...options, mode });
      if (!model.ok) throw new Error(model.error);
      const { page } = model;
      const pdf = pages[i]!.page;
      expect({ width: page.width, height: page.height }).toEqual({ width: pdf.width, height: pdf.height });

      // Text: same items, fonts, sizes, positions and fill.
      const pdfTexts = pdf.elements.filter((e) => e.kind === 'text');
      expect(page.texts.map((t) => t.text)).toEqual(pdfTexts.map((e) => e.text));
      page.texts.forEach((t, k) => {
        const e = pdfTexts[k]!;
        if (e.kind !== 'text') return;
        expect(t.font, t.text).toBe(e.font);
        expect(t.size).toBeCloseTo(e.size, 6);
        expect(t.x, t.text).toBeCloseTo(e.bbox.x, 2);
        expect(t.y, t.text).toBeCloseTo(page.height - (e.bbox.y - fontMetrics(e.font).descent * e.size), 2);
      });
      expect(page.texts.map((t) => t.shade)).toEqual(pdfTexts.map((e) => e.kind === 'text' && e.shade));

      // Paths, maze by maze in the PDF's order: solution (answer page), walls, then each arrow's shaft and head.
      const pdfPaths = pdf.elements.filter((e) => e.kind === 'path');
      let k = 0;
      const flip = (p: { x: number; y: number }) => ({ x: p.x, y: page.height - p.y });
      for (const maze of page.mazes) {
        if (mode === 'answer') {
          const e = pdfPaths[k++]!;
          expect(e.role).toBe('answer');
          expect(e.kind === 'path' && e.stroke).toEqual({ width: maze.path!.width, shade: ANSWER_SHADE });
          const xs = maze.path!.points.map((p) => p.x);
          expect(e.bbox.x).toBeCloseTo(Math.min(...xs) - maze.path!.width / 2, 2);
        } else expect(maze.path).toBeNull();
        for (const w of maze.walls) {
          const e = pdfPaths[k++]!;
          expect(e.kind === 'path' && e.stroke!.width).toBe(maze.wallWidth);
          const c = flip({ x: (w.x1 + w.x2) / 2, y: (w.y1 + w.y2) / 2 });
          expect(centre(e).x).toBeCloseTo(c.x, 2);
          expect(centre(e).y).toBeCloseTo(c.y, 2);
        }
        for (const a of maze.arrows) {
          const shaft = pdfPaths[k++]!;
          expect(shaft.kind === 'path' && shaft.stroke!.width).toBe(a.shaft.width);
          expect(centre(shaft).x).toBeCloseTo((a.shaft.x1 + a.shaft.x2) / 2, 2);
          const head = pdfPaths[k++]!;
          expect(head.kind === 'path' && head.fill).toBe(1);
          expect(head.bbox.x).toBeCloseTo(Math.min(...a.head.map((p) => p.x)), 2);
        }
        expect(maze.arrows).toHaveLength(2);
      }
      expect(k).toBe(pdfPaths.length);
    }
  });

  it('refuses a page the PDF would refuse', () => {
    const big = mazes(40, 50, 'corners');
    const options = { pageSize: 'letter', title: 'Maze', credit: null, mode: 'puzzle', minCellSizeIn: MAZE_MIN_CELL_IN.kids, difficultyLabel: 'Hard' } as const;
    expect(mazePage(big.slice(0, 1), options)).toMatchObject({ ok: false, error: expect.stringMatching(/doesn’t fit/) });
    expect(mazePage(big.slice(0, 3), options).ok).toBe(false);
  });
});
