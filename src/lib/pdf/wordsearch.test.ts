import { beforeAll, describe, expect, it } from 'vitest';
import { contentBox, getTrim, INTERIOR } from '@lib/kdp';
import {
  addPage,
  createDocument,
  drawWordSearch,
  layoutWordSearch,
  WORD_SEARCH_STYLES,
  wordSearchHeading,
  type Box,
  type DrawnElement,
  type FontBytes,
  type WordSearchDrawOptions,
} from '@lib/pdf';
import type { WordSearchResult } from '@lib/puzzles';
import { elementProblems, inspectPdf, loadFontBytes } from './__tests__/harness';
import { sampleWordSearch } from './__tests__/wordsearch-fixtures';

const FIXED_DATE = new Date('2026-01-01T00:00:00Z');
let fonts: FontBytes;
beforeAll(() => {
  fonts = loadFontBytes();
});

const box6x9 = contentBox({ trim: getTrim('6x9'), pageCount: 120, pageNumber: 1, bleed: false });
const box85x11 = contentBox({ trim: getTrim('8.5x11'), pageCount: 120, pageNumber: 1, bleed: false });
const puzzle15 = sampleWordSearch({ seed: 7, size: 15, count: 16 });

async function draw(result: WordSearchResult, options: WordSearchDrawOptions, box: Box = box6x9, trim = '6x9') {
  const doc = await createDocument({ title: 'T', author: 'A', creationDate: FIXED_DATE, fonts, record: true });
  const page = addPage(doc, { trim: getTrim(trim), bleed: false });
  const outcome = drawWordSearch(page, box, result, options);
  return { doc, page, outcome };
}

const texts = (elements: DrawnElement[]) => elements.filter((e) => e.kind === 'text');

describe('wordSearchHeading', () => {
  it('names the puzzle, or its solution', () => {
    expect(wordSearchHeading({ puzzleNumber: 12, title: 'Animals' })).toBe('Puzzle 12: Animals');
    expect(wordSearchHeading({ puzzleNumber: 12, title: 'Animals', showAnswers: true })).toBe('Solution 12: Animals');
    expect(wordSearchHeading({ puzzleNumber: 3 })).toBe('Puzzle 3');
    expect(wordSearchHeading({ title: 'Animals' })).toBe('Animals');
    expect(wordSearchHeading({ title: 'Animals', showAnswers: true })).toBe('Animals: solution');
    expect(wordSearchHeading({})).toBeNull();
    expect(wordSearchHeading({ showAnswers: true })).toBe('Solution');
  });
});

describe('drawWordSearch', () => {
  it('draws every grid letter once, centred in its cell, inside the box', async () => {
    const { page, outcome } = await draw(puzzle15, { puzzleNumber: 1, title: 'Animals' });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const { grid: g, cell } = outcome.layout;
    const letters = texts(page.elements).filter((e) => e.font === WORD_SEARCH_STYLES.standard.fonts.letters);
    expect(letters).toHaveLength(15 * 15);
    letters.forEach((e, i) => {
      const row = Math.floor(i / 15);
      const col = i % 15;
      expect(e.text).toBe(puzzle15.grid[row]![col]);
      const centreX = g.x + (col + 0.5) * cell;
      expect(e.bbox.x + e.bbox.width / 2).toBeCloseTo(centreX, 6);
    });
    expect(elementProblems(page.elements, box6x9)).toEqual([]);
  });

  it('fills the box: the grid is as wide as the box or as tall as the room left for it', async () => {
    const { outcome } = await draw(puzzle15, { puzzleNumber: 1 });
    if (!outcome.ok) throw new Error(outcome.error);
    const { grid } = outcome.layout;
    const frame = WORD_SEARCH_STYLES.standard.frameWidth;
    expect(grid.width).toBeCloseTo(box6x9.width - frame, 6);
  });

  it('lists the word bank alphabetically, in balanced columns below the grid', async () => {
    const { page, outcome } = await draw(puzzle15, { puzzleNumber: 1 });
    if (!outcome.ok) throw new Error(outcome.error);
    const { bank, grid } = outcome.layout;
    expect(bank).not.toBeNull();
    const sorted = puzzle15.placements.map((p) => p.display).sort((a, b) => a.localeCompare(b, 'en'));
    expect(bank!.columns.flat()).toEqual(sorted);
    const lengths = bank!.columns.map((c) => c.length);
    expect(Math.max(...lengths) - Math.min(...lengths)).toBeLessThanOrEqual(1);
    expect(lengths).toEqual([...lengths].sort((a, b) => b - a));
    const bankTexts = texts(page.elements).filter((e) => sorted.includes(e.text));
    expect(bankTexts).toHaveLength(sorted.length);
    for (const e of bankTexts) expect(e.bbox.y + e.bbox.height).toBeLessThan(grid.y);
  });

  it('leaves the word bank out when asked', async () => {
    const { page, outcome } = await draw(puzzle15, { wordBank: false });
    expect(outcome.ok && outcome.layout.bank).toBeNull();
    expect(texts(page.elements)).toHaveLength(15 * 15);
  });

  it('shrinks the word bank toward its minimum before giving up', async () => {
    const { standard } = WORD_SEARCH_STYLES;
    const sizes: number[] = [];
    for (let height = 240; height <= 400; height += 2) {
      const doc = await createDocument({ title: 'T', author: 'A', creationDate: FIXED_DATE, fonts });
      const fit = layoutWordSearch(doc, { ...box6x9, height }, puzzle15, {});
      if (fit.ok) sizes.push(fit.layout.bank!.size);
    }
    expect(sizes.some((s) => s < standard.bank.size)).toBe(true);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(standard.bank.minSize);
  });

  it('draws grid lines only when asked, all at least 0.75 pt', async () => {
    const plain = await draw(puzzle15, { wordBank: false });
    const lined = await draw(puzzle15, { wordBank: false, gridLines: true });
    const paths = (els: DrawnElement[]) => els.filter((e) => e.kind === 'path');
    expect(paths(plain.page.elements)).toHaveLength(1); // the frame
    expect(paths(lined.page.elements)).toHaveLength(1 + 14 + 14);
    for (const p of paths(lined.page.elements)) {
      expect(p.kind === 'path' && p.stroke!.width).toBeGreaterThanOrEqual(INTERIOR.minLineWidthPt);
    }
  });

  it('marks each placed word with a capsule around its first and last cells', async () => {
    const { page, outcome } = await draw(puzzle15, { showAnswers: true, wordBank: false });
    if (!outcome.ok) throw new Error(outcome.error);
    const { grid, cell } = outcome.layout;
    const capsules = page.elements.filter((e) => e.kind === 'path' && e.stroke && e.bbox.width < grid.width - 1);
    expect(capsules).toHaveLength(puzzle15.placements.length);
    puzzle15.placements.forEach((p, i) => {
      const b = capsules[i]!.bbox;
      for (const c of [p.cells[0]!, p.cells.at(-1)!]) {
        const x = grid.x + (c.col + 0.5) * cell;
        const y = grid.y + grid.height - (c.row + 0.5) * cell;
        expect(x).toBeGreaterThan(b.x);
        expect(x).toBeLessThan(b.x + b.width);
        expect(y).toBeGreaterThan(b.y);
        expect(y).toBeLessThan(b.y + b.height);
      }
      expect(b.x).toBeGreaterThanOrEqual(grid.x);
      expect(b.x + b.width).toBeLessThanOrEqual(grid.x + grid.width);
    });
    expect(elementProblems(page.elements, box6x9)).toEqual([]);
  });

  it('uses Atkinson Hyperlegible with letters of at least 16 pt in large print', async () => {
    const small = sampleWordSearch({ seed: 3, size: 12, difficulty: 'easy', count: 10 });
    const { page, outcome } = await draw(small, { largePrint: true, puzzleNumber: 4 }, box85x11, '8.5x11');
    if (!outcome.ok) throw new Error(outcome.error);
    const { largePrint } = WORD_SEARCH_STYLES;
    expect(outcome.layout.letterSize).toBeGreaterThanOrEqual(16);
    const fontsUsed = new Set(texts(page.elements).map((e) => e.font));
    expect([...fontsUsed].every((f) => f.startsWith('atkinson'))).toBe(true);
    expect(fontsUsed.has(largePrint.fonts.letters)).toBe(true);
    expect(elementProblems(page.elements, box85x11)).toEqual([]);
  });

  it('refuses a large-print grid that cannot reach 16 pt, suggesting a size, and draws nothing', async () => {
    const big = sampleWordSearch({ seed: 5, size: 25, difficulty: 'hard' });
    const { page, outcome } = await draw(big, { largePrint: true }, box6x9);
    expect(outcome).toEqual({
      ok: false,
      code: 'doesnt-fit',
      error: expect.stringMatching(/25 × 25.*large print.*16 pt.*\d+ × \d+ or smaller/),
    });
    expect(page.elements).toEqual([]);
  });

  it('gives the same drawing and the same bytes for the same input', async () => {
    const options = { showAnswers: true, puzzleNumber: 9, title: 'Animals', gridLines: true };
    const a = await draw(puzzle15, options);
    const b = await draw(puzzle15, options);
    expect(a.page.elements).toEqual(b.page.elements);
    expect(await a.doc.save()).toEqual(await b.doc.save());
  });

  it('embeds only the fonts it is given, subset', async () => {
    const doc = await createDocument({
      title: 'T',
      author: 'A',
      creationDate: FIXED_DATE,
      fonts: loadFontBytes(['geist-regular', 'geist-medium', 'geist-semibold']),
    });
    drawWordSearch(addPage(doc, { trim: getTrim('6x9'), bleed: false }), box6x9, puzzle15, { puzzleNumber: 1 });
    const pdf = await inspectPdf(await doc.save());
    expect(pdf.fonts.map((f) => f.baseFont).sort()).toEqual(['GEISTM+Geist-Medium', 'GEISTR+Geist-Regular', 'GEISTS+Geist-SemiBold']);
    expect(pdf.fonts.every((f) => f.subset && f.fontFile)).toBe(true);
  });
});
