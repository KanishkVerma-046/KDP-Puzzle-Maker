import { describe, expect, it } from 'vitest';
import { contentBox, getTrim, inToPt, INTERIOR } from '@lib/kdp';
import {
  addPage,
  ANSWER_SHADE,
  createDocument,
  drawMaze,
  fitMaze,
  mazeSpec,
  SHADES,
  type Box,
  type DrawnElement,
  type MazeDrawOptions,
} from '@lib/pdf';
import { generateMaze, mazePresets, toWallSegments, type MazeDifficulty, type MazeResult } from '@lib/puzzles';
import { elementProblems, inspectPdf, loadFontBytes } from './__tests__/harness';

const FIXED_DATE = new Date('2026-01-01T00:00:00Z');
const fonts = loadFontBytes();
const box6x9 = contentBox({ trim: getTrim('6x9'), pageCount: 120, pageNumber: 1, bleed: false });
const box85x11 = contentBox({ trim: getTrim('8.5x11'), pageCount: 120, pageNumber: 1, bleed: false });
const kids = generateMaze({ cols: 10, rows: 13, algorithm: 'backtracker', seed: 4 });
const adult = generateMaze({ cols: 24, rows: 32, algorithm: 'wilson', seed: 8, endpoints: 'farthest' });
const ADULT = 0.15;
const KIDS = 0.4;

async function draw(maze: MazeResult, options: MazeDrawOptions, box: Box = box6x9, trim = '6x9') {
  const doc = await createDocument({ title: 'T', author: 'A', creationDate: FIXED_DATE, fonts, record: true });
  const page = addPage(doc, { trim: getTrim(trim), bleed: false });
  const outcome = drawMaze(page, box, maze, options);
  return { doc, page, outcome };
}

const texts = (els: DrawnElement[]) => els.filter((e) => e.kind === 'text');
const strokeWidth = (e: DrawnElement) => (e.kind === 'path' && e.stroke ? e.stroke.width : 0);
const overlaps = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe('drawMaze', () => {
  it('draws every wall segment once, in black, at least 0.75 pt', async () => {
    const { page, outcome } = await draw(adult, { mode: 'puzzle', minCellSizeIn: ADULT, puzzleNumber: 1 });
    if (!outcome.ok) throw new Error(outcome.error);
    const walls = page.elements.filter((e) => e.kind === 'path' && e.role === undefined && strokeWidth(e) === outcome.layout.wall);
    expect(walls).toHaveLength(toWallSegments(adult).length);
    expect(outcome.layout.wall).toBeGreaterThanOrEqual(INTERIOR.minLineWidthPt);
    for (const w of walls) expect(w.kind === 'path' && w.stroke!.shade).toBe(SHADES.black);
    expect(elementProblems(page.elements, box6x9)).toEqual([]);
  });

  it('scales the wall with the cell, never under 0.75 pt', () => {
    const small = fitMaze(box85x11, { ...mazeSpec(adult), minCellSizeIn: ADULT, mode: 'puzzle' });
    const big = fitMaze(box85x11, { cols: 8, rows: 10, endpoints: 'corners', minCellSizeIn: KIDS, mode: 'puzzle' });
    if (!small.ok || !big.ok) throw new Error('should fit');
    expect(big.layout.cell).toBeGreaterThan(small.layout.cell);
    expect(big.layout.wall).toBeGreaterThan(small.layout.wall);
    expect(small.layout.wall).toBeGreaterThanOrEqual(0.75);
  });

  it('marks start and finish outside the openings, with labels of at least 7 pt, never over a wall', async () => {
    for (const maze of [kids, adult]) {
      const { page, outcome } = await draw(maze, { mode: 'puzzle', minCellSizeIn: maze === kids ? KIDS : ADULT });
      if (!outcome.ok) throw new Error(outcome.error);
      const labels = texts(page.elements);
      expect(labels.map((e) => e.text)).toEqual(['Start', 'Finish']);
      for (const e of labels) expect(e.size).toBeGreaterThanOrEqual(INTERIOR.minFontSizePt);
      const markers = page.elements.filter((e) => e.kind === 'text' || (e.kind === 'path' && strokeWidth(e) !== outcome.layout.wall));
      expect(markers).toHaveLength(2 + 4); // two labels; a shaft and a head per arrow
      const walls = page.elements.filter((e) => e.kind === 'path' && strokeWidth(e) === outcome.layout.wall);
      for (const m of markers) for (const w of walls) expect(overlaps(m.bbox, w.bbox), 'marker over a wall').toBe(false);
      expect(elementProblems(page.elements, box6x9)).toEqual([]);
    }
  });

  it('grows the Start and Finish markers with big kids’ cells, never past 16 pt labels', () => {
    const spec = { cols: 8, rows: 10, endpoints: 'corners' as const, mode: 'puzzle' as const };
    const kidsFit = fitMaze(box85x11, { ...spec, minCellSizeIn: KIDS });
    const adultFit = fitMaze(box85x11, { ...spec, minCellSizeIn: ADULT });
    if (!kidsFit.ok || !adultFit.ok) throw new Error('should fit');
    expect(adultFit.layout.markers.labelSize).toBe(10);
    expect(kidsFit.layout.markers.labelSize).toBeGreaterThan(14);
    expect(kidsFit.layout.markers.labelSize).toBeLessThanOrEqual(16);
    expect(kidsFit.layout.markers.arrow.length).toBeGreaterThan(adultFit.layout.markers.arrow.length);
  });

  it('answer mode: the solution as one grey line through the cell centres, narrower than the corridor', async () => {
    const { page, outcome } = await draw(adult, { mode: 'answer', minCellSizeIn: ADULT, puzzleNumber: 1 });
    if (!outcome.ok) throw new Error(outcome.error);
    const { cell, wall, pathWidth, maze: m } = outcome.layout;
    const answer = page.elements.filter((e) => e.role === 'answer');
    expect(answer).toHaveLength(1);
    expect(answer[0]).toMatchObject({ kind: 'path', stroke: { width: pathWidth, shade: ANSWER_SHADE } });
    expect(pathWidth).toBeGreaterThanOrEqual(0.75);
    expect(pathWidth).toBeLessThan((cell - wall) / 2);
    const b = answer[0]!.bbox;
    for (const i of adult.solutionPath) {
      const x = m!.x + ((i % adult.cols) + 0.5) * cell;
      const y = m!.y + m!.height - (Math.floor(i / adult.cols) + 0.5) * cell;
      expect(x).toBeGreaterThan(b.x);
      expect(x).toBeLessThan(b.x + b.width);
      expect(y).toBeGreaterThan(b.y);
      expect(y).toBeLessThan(b.y + b.height);
    }
    expect(elementProblems(page.elements, box6x9)).toEqual([]);
  });

  it('scales the path width with the cell', () => {
    const fits = [0.15, 0.25, 0.4].map((size) =>
      fitMaze(box85x11, { cols: Math.floor(500 / inToPt(size)), rows: Math.floor(600 / inToPt(size)), endpoints: 'corners', minCellSizeIn: size, mode: 'answer' }),
    );
    const widths = fits.map((f) => (f.ok ? f.layout.pathWidth : NaN));
    expect(widths).toEqual([...widths].sort((a, b) => a - b));
    expect(new Set(widths).size).toBe(3);
  });

  it('large print: Atkinson labels and heading at 16 pt or more', async () => {
    const { page, outcome } = await draw(kids, { mode: 'answer', minCellSizeIn: KIDS, largePrint: true, puzzleNumber: 2 }, box85x11, '8.5x11');
    if (!outcome.ok) throw new Error(outcome.error);
    expect(texts(page.elements).every((e) => e.font.startsWith('atkinson'))).toBe(true);
    expect(texts(page.elements)[0]).toMatchObject({ text: 'Solution 2', font: 'atkinson-bold' });
    expect(elementProblems(page.elements, box85x11, { largePrint: true })).toEqual([]);
  });

  it('refuses cells under the minimum, naming the largest maze that fits, and draws nothing', async () => {
    const big = generateMaze({ cols: 30, rows: 40, algorithm: 'wilson', seed: 2 });
    const { page, outcome } = await draw(big, { mode: 'puzzle', minCellSizeIn: KIDS });
    expect(outcome.ok).toBe(false);
    expect(!outcome.ok && outcome.error).toMatch(/30 × 40 maze doesn’t fit: its cells would be [\d.]+\u00A0in, under the 0\.4\u00A0in minimum\. Use at most \d+ columns and \d+ rows/);
    expect(outcome.largest).not.toBeNull();
    expect(page.elements).toEqual([]);
  });

  it('gives the same bytes for the same input', async () => {
    const a = await draw(adult, { mode: 'answer', minCellSizeIn: ADULT, puzzleNumber: 5, title: 'Twisty' });
    const b = await draw(adult, { mode: 'answer', minCellSizeIn: ADULT, puzzleNumber: 5, title: 'Twisty' });
    expect(await a.doc.save()).toEqual(await b.doc.save());
    const pdf = await inspectPdf(await a.doc.save());
    expect(pdf.fonts.every((f) => f.subset && f.fontFile)).toBe(true);
  });
});

describe('mazePresets on the common trims', () => {
  const trims = ['8.5x11', '8x10', '6x9', '5x8'];
  const fits = (trim: string, level: MazeDifficulty, size: 'min' | 'max', prints: boolean[]) => {
    const p = mazePresets[level];
    const box = contentBox({ trim: getTrim(trim), pageCount: 120, pageNumber: 1, bleed: false });
    const spec = { cols: p.cols[size], rows: p.rows[size], endpoints: p.endpoints, minCellSizeIn: p.minCellSizeIn };
    return prints.every((largePrint) => fitMaze(box, { ...spec, mode: 'answer', largePrint, puzzleNumber: 100, title: 'Maze' }).ok);
  };

  it('uses 0.4 in cells for kids (easy) and 0.15 in for adults', () => {
    expect([mazePresets.easy, mazePresets.medium, mazePresets.hard].map((p) => p.minCellSizeIn)).toEqual([KIDS, ADULT, ADULT]);
  });

  // Large print (16\u00A0pt labels) leaves a little less room: the builder takes the largest size the fit check allows.
  it.each(['easy', 'medium', 'hard'] as const)('%s: the smallest size fits every common trim, the largest fits 8.5 × 11', (level) => {
    for (const trim of trims) expect(fits(trim, level, 'min', [false, true]), trim).toBe(true);
    expect(fits('8.5x11', level, 'max', [false])).toBe(true);
  });
});

describe('fitMaze', () => {
  it('names the largest maze that fits: one more column or row does not', () => {
    for (const [box, min, endpoints] of [
      [box6x9, KIDS, 'corners'],
      [box6x9, ADULT, 'farthest'],
      [box85x11, ADULT, 'corners'],
    ] as const) {
      const base = { endpoints, minCellSizeIn: min, mode: 'puzzle' as const, puzzleNumber: 1 };
      const { largest } = fitMaze(box, { ...base, cols: 2, rows: 2 });
      const { cols, rows } = largest!;
      expect(fitMaze(box, { ...base, cols, rows }).ok).toBe(true);
      expect(fitMaze(box, { ...base, cols: cols + 1, rows }).ok).toBe(false);
      expect(fitMaze(box, { ...base, cols, rows: rows + 1 }).ok).toBe(false);
    }
  });

  it('agrees with the renderer across seeds, algorithms, endpoints and modes', async () => {
    const algorithms = ['backtracker', 'wilson', 'prim'] as const;
    for (let seed = 1; seed <= 12; seed++) {
      const maze = generateMaze({ cols: 12 + seed, rows: 16 + seed, algorithm: algorithms[seed % 3]!, seed, endpoints: seed % 2 ? 'farthest' : 'corners' });
      const options = { mode: seed % 4 < 2 ? ('puzzle' as const) : ('answer' as const), minCellSizeIn: ADULT, puzzleNumber: seed };
      const { page, outcome } = await draw(maze, options);
      expect(fitMaze(box6x9, { ...mazeSpec(maze), ...options })).toEqual(outcome);
      if (outcome.ok) expect(elementProblems(page.elements, box6x9), `seed ${seed}`).toEqual([]);
    }
  });
});
