import { describe, expect, it } from 'vitest';
import { contentBox, getTrim } from '@lib/kdp';
import {
  addPage,
  ANSWER_SHADE,
  createDocument,
  drawAnswerThumbnail,
  fitAnswerThumbnail,
  LARGE_PRINT_COMPACT_ANSWER_MIN_FONT_PT,
  LARGE_PRINT_MIN_FONT_PT,
  mazeSpec,
  thumbnailBoxes,
  wordSearchSpec,
  type Box,
  type PuzzleKind,
  type PuzzleResults,
} from '@lib/pdf';
import { generateMaze, generateSudoku, type MazeResult } from '@lib/puzzles';
import { elementProblems, inspectPdf, loadFontBytes, pdfProblems } from './__tests__/harness';
import { sampleWordSearch } from './__tests__/wordsearch-fixtures';

const FIXED_DATE = new Date('2026-01-01T00:00:00Z');
const fonts = loadFontBytes();
const trim5x8 = getTrim('5x8');
const box5x8 = contentBox({ trim: trim5x8, pageCount: 120, pageNumber: 1, bleed: false });
const box85x11 = contentBox({ trim: getTrim('8.5x11'), pageCount: 120, pageNumber: 1, bleed: false });

const overlaps = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe('thumbnailBoxes', () => {
  it('splits a box into equal cells with gaps, reading order, no overlaps, all inside', () => {
    for (const count of [4, 5, 6, 7, 8, 9]) {
      const boxes = thumbnailBoxes(box5x8, count);
      expect(boxes).toHaveLength(count);
      boxes.forEach((b, i) => {
        expect(b.x).toBeGreaterThanOrEqual(box5x8.x - 1e-9);
        expect(b.y).toBeGreaterThanOrEqual(box5x8.y - 1e-9);
        expect(b.x + b.width).toBeLessThanOrEqual(box5x8.x + box5x8.width + 1e-9);
        expect(b.y + b.height).toBeLessThanOrEqual(box5x8.y + box5x8.height + 1e-9);
        for (const other of boxes.slice(i + 1)) expect(overlaps(b, other)).toBe(false);
      });
      // Reading order: left to right, then top to bottom.
      expect(boxes[1]!.x).toBeGreaterThan(boxes[0]!.x);
    }
    // On a portrait page, 6 go in 2 columns × 3 rows (squarer cells for square grids).
    expect(new Set(thumbnailBoxes(box5x8, 6).map((b) => b.x)).size).toBe(2);
    expect(new Set(thumbnailBoxes(box5x8, 9).map((b) => b.x)).size).toBe(3);
  });
});

/** Nine solutions of one kind on a 5\u00A0× 8\u00A0page: every one drawn passes the checks; any refused says why. */
async function ninePerPage<K extends PuzzleKind>(kind: K, make: (seed: number) => PuzzleResults[K], largePrint = false) {
  const doc = await createDocument({ title: 'T', author: 'A', creationDate: FIXED_DATE, fonts, record: true });
  const page = addPage(doc, { trim: trim5x8, bleed: false });
  const drawn: number[] = [];
  const refused: string[] = [];
  for (const [i, box] of thumbnailBoxes(box5x8, 9, { largePrint }).entries()) {
    const before = page.elements.length;
    const fit = drawAnswerThumbnail(kind, page, box, make(i + 1), { label: `Puzzle ${i + 1}`, largePrint });
    if (fit.ok) {
      drawn.push(i);
      expect(elementProblems(page.elements.slice(before), box, { largePrint }), `${kind} ${i + 1}`).toEqual([]);
    } else {
      expect(page.elements).toHaveLength(before);
      expect(fit.error).toMatch(/fewer solutions on each page/);
      refused.push(fit.error);
    }
  }
  const pdf = await inspectPdf(await doc.save());
  expect(pdfProblems(pdf, [{ width: 360, height: 576 }])).toEqual([]);
  return { page, drawn, refused };
}

describe('drawAnswerThumbnail: 9 per page on 5 × 8, the worst case', () => {
  it('sudoku: all nine fit, givens bold black and filled-in digits grey', async () => {
    const { page, drawn } = await ninePerPage('sudoku', (seed) => generateSudoku({ difficulty: 'expert', seed }));
    expect(drawn).toHaveLength(9);
    const digits = page.elements.filter((e) => e.kind === 'text' && /^\d$/.test(e.text));
    expect(digits).toHaveLength(9 * 81);
    expect(digits.filter((e) => e.role === 'answer').every((e) => e.kind === 'text' && e.shade === ANSWER_SHADE)).toBe(true);
    expect(page.elements.filter((e) => e.kind === 'text' && /^Puzzle \d$/.test(e.text))).toHaveLength(9);
  });

  it('maze: medium mazes fit with a grey path; a hard maze is refused with a reason', async () => {
    const medium = await ninePerPage('maze', (seed) => generateMaze({ cols: 20, rows: 26, algorithm: 'wilson', seed }));
    expect(medium.drawn).toHaveLength(9);
    expect(medium.page.elements.filter((e) => e.role === 'answer')).toHaveLength(9);
    const hard = await ninePerPage('maze', (seed) => generateMaze({ cols: 40, rows: 52, algorithm: 'wilson', seed, endpoints: 'farthest' }));
    expect(hard.drawn).toEqual([]);
    expect(hard.refused[0]).toMatch(/40 × 52 maze doesn’t fit: its cells would be [\d.]+\u00A0in, under the 0\.05\u00A0in minimum/);
  });

  it('word search: refused (letters would fall under 7 pt), saying to put fewer on each page', async () => {
    const { drawn, refused } = await ninePerPage('wordsearch', (seed) => sampleWordSearch({ seed, size: 15, count: 15 }));
    expect(drawn).toEqual([]);
    expect(refused[0]).toMatch(/15 × 15 grid doesn’t fit: its letters would be [\d.]+\u00A0pt, under the 7\u00A0pt minimum/);
  });

  it('word search: 15 × 15 solutions fit four to a 6 × 9 page and six to 8.5 × 11; 5 × 8 takes 12 × 12 four up', async () => {
    const box6x9 = contentBox({ trim: getTrim('6x9'), pageCount: 120, pageNumber: 1, bleed: false });
    const fits = (box: Box, count: number, size: number) => {
      const spec = { rows: size, cols: size, words: [] };
      return thumbnailBoxes(box, count).every((cell) => fitAnswerThumbnail('wordsearch', cell, spec, { label: 'Puzzle 1' }).ok);
    };
    expect(fits(box6x9, 4, 15)).toBe(true);
    expect(fits(box85x11, 6, 15)).toBe(true);
    expect(fits(box5x8, 4, 12)).toBe(true);
    expect(fits(box5x8, 4, 13)).toBe(false);
    expect(fits(box5x8, 2, 15)).toBe(true);
  });

  it('large print: every item at 16 pt or more, or refused', async () => {
    const { drawn } = await ninePerPage('sudoku', (seed) => generateSudoku({ difficulty: 'easy', seed }), true);
    expect(drawn).toEqual([]);
    const doc = await createDocument({ title: 'T', author: 'A', creationDate: FIXED_DATE, fonts, record: true });
    const page = addPage(doc, { trim: getTrim('8.5x11'), bleed: false });
    const cells = thumbnailBoxes(box85x11, 4, { largePrint: true });
    const maze: MazeResult = generateMaze({ cols: 12, rows: 15, algorithm: 'backtracker', seed: 1 });
    const halves = thumbnailBoxes(box85x11, 2, { largePrint: true });
    const second = addPage(doc, { trim: getTrim('8.5x11'), bleed: false });
    const fits = [
      drawAnswerThumbnail('sudoku', page, cells[0]!, generateSudoku({ difficulty: 'easy', seed: 1 }), { label: 'Puzzle 1', largePrint: true }),
      drawAnswerThumbnail('maze', page, cells[1]!, maze, { label: 'Puzzle 2', largePrint: true }),
      // A 10 × 10 grid needs 16\u00A0pt letters: two to a large-print page.
      drawAnswerThumbnail('wordsearch', second, halves[0]!, sampleWordSearch({ seed: 1, size: 10, count: 8 }), { label: 'Puzzle 3', largePrint: true }),
    ];
    expect(fits.map((f) => f.ok)).toEqual([true, true, true]);
    expect(elementProblems(page.elements, box85x11, { largePrint: true })).toEqual([]);
    expect(elementProblems(second.elements, box85x11, { largePrint: true })).toEqual([]);
  });

  it('large print, compact answers: grid letters and digits from 12 pt, labels still 16 pt', async () => {
    const doc = await createDocument({ title: 'T', author: 'A', creationDate: FIXED_DATE, fonts, record: true });
    const page = addPage(doc, { trim: getTrim('8.5x11'), bleed: false });
    const cells = thumbnailBoxes(box85x11, 4, { largePrint: true });
    const result = sampleWordSearch({ seed: 2, size: 12, count: 10 });
    const options = { label: 'Puzzle 1', largePrint: true };
    // 12 × 12 at 16 pt is ~4.4 in wide: too wide for a quarter page at full size.
    expect(fitAnswerThumbnail('wordsearch', cells[0]!, wordSearchSpec(result), options).ok).toBe(false);
    const fit = drawAnswerThumbnail('wordsearch', page, cells[0]!, result, { ...options, largePrintAnswers: 'compact' });
    const sudoku = drawAnswerThumbnail('sudoku', page, cells[1]!, generateSudoku({ difficulty: 'easy', seed: 1 }), { label: 'Puzzle 2', largePrint: true, largePrintAnswers: 'compact' });
    if (!fit.ok || !sudoku.ok) throw new Error('should fit');
    expect(fit.layout.letterSize).toBeGreaterThanOrEqual(LARGE_PRINT_COMPACT_ANSWER_MIN_FONT_PT);
    expect(fit.layout.letterSize).toBeLessThan(LARGE_PRINT_MIN_FONT_PT);
    const grids = [fit.layout.grid, sudoku.layout.grid];
    expect(elementProblems(page.elements, box85x11, { largePrint: true, compactAnswers: grids })).toEqual([]);
    // Without the exception the harness flags the letters, never the labels.
    const flagged = elementProblems(page.elements, box85x11, { largePrint: true });
    expect(flagged.length).toBeGreaterThan(0);
    expect(flagged.some((p) => p.includes('Puzzle'))).toBe(false);
    const labels = page.elements.filter((e) => e.kind === 'text' && e.text.startsWith('Puzzle'));
    expect(labels.map((e) => (e.kind === 'text' ? e.size : 0))).toEqual([16, 16]);
  });

  it('sets each grid just below its label, not centred in the cell', async () => {
    const doc = await createDocument({ title: 'T', author: 'A', creationDate: FIXED_DATE, fonts, record: true });
    const cell = thumbnailBoxes(box5x8, 4)[0]!;
    const puzzles = {
      sudoku: generateSudoku({ difficulty: 'easy', seed: 1 }),
      maze: generateMaze({ cols: 12, rows: 12, algorithm: 'wilson', seed: 1 }),
      wordsearch: sampleWordSearch({ seed: 1, size: 10, count: 8 }),
    };
    for (const kind of ['sudoku', 'maze', 'wordsearch'] as const) {
      const page = addPage(doc, { trim: trim5x8, bleed: false });
      expect(drawAnswerThumbnail(kind, page, cell, puzzles[kind] as never, { label: 'Puzzle 1' }).ok).toBe(true);
      const label = page.elements.find((e) => e.kind === 'text' && e.text === 'Puzzle 1')!;
      const drawingTop = Math.max(...page.elements.filter((e) => e.kind === 'path').map((e) => e.bbox.y + e.bbox.height));
      expect(label.bbox.y - drawingTop, kind).toBeLessThan(12);
      expect(label.bbox.y - drawingTop, kind).toBeGreaterThan(0);
    }
  });

  it('fitAnswerThumbnail agrees with drawAnswerThumbnail', async () => {
    const doc = await createDocument({ title: 'T', author: 'A', creationDate: FIXED_DATE, fonts, record: true });
    const page = addPage(doc, { trim: trim5x8, bleed: false });
    const cell = thumbnailBoxes(box5x8, 6)[0]!;
    const maze = generateMaze({ cols: 25, rows: 30, algorithm: 'prim', seed: 3 });
    const ws = sampleWordSearch({ seed: 2, size: 12, count: 10 });
    const label = { label: 'Puzzle 7' };
    expect(fitAnswerThumbnail('maze', cell, mazeSpec(maze), label)).toEqual(drawAnswerThumbnail('maze', page, cell, maze, label));
    expect(fitAnswerThumbnail('wordsearch', cell, wordSearchSpec(ws), label)).toEqual(drawAnswerThumbnail('wordsearch', page, cell, ws, label));
    const sudoku = generateSudoku({ difficulty: 'medium', seed: 3 });
    expect(fitAnswerThumbnail('sudoku', cell, null, label)).toEqual(drawAnswerThumbnail('sudoku', page, cell, sudoku, label));
  });
});
