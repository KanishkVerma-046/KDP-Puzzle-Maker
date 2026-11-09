import { beforeAll, describe, expect, it } from 'vitest';
import { contentBox, getTrim, INTERIOR } from '@lib/kdp';
import {
  addPage,
  addPageOfSize,
  ANSWER_SHADE,
  answerMarks,
  createDocument,
  drawWordSearch,
  fitWordSearch,
  fontMetrics,
  JUMBO_PRINT,
  LARGE_PRINT_MIN_FONT_PT,
  measureText,
  printableLayout,
  puzzleHeading,
  SHADES,
  WORD_SEARCH_STYLES,
  wordSearchSpec,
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

describe('puzzleHeading', () => {
  it('names the puzzle, or its solution', () => {
    expect(puzzleHeading({ puzzleNumber: 12, title: 'Animals' })).toBe('Puzzle 12: Animals');
    expect(puzzleHeading({ puzzleNumber: 12, title: 'Animals', mode: 'answer' })).toBe('Solution 12: Animals');
    expect(puzzleHeading({ puzzleNumber: 3 })).toBe('Puzzle 3');
    expect(puzzleHeading({ title: 'Animals' })).toBe('Animals');
    expect(puzzleHeading({ title: 'Animals', mode: 'answer' })).toBe('Animals: solution');
    expect(puzzleHeading({})).toBeNull();
    expect(puzzleHeading({ mode: 'answer' })).toBe('Solution');
  });

  it('adds a difficulty label after a middle dot', () => {
    expect(puzzleHeading({ puzzleNumber: 4, label: 'Hard' })).toBe('Puzzle 4 · Hard');
    expect(puzzleHeading({ puzzleNumber: 4, title: 'Classic', label: 'Hard', mode: 'answer' })).toBe('Solution 4: Classic · Hard');
    expect(puzzleHeading({ label: 'Hard' })).toBe('Hard');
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
      const fit = fitWordSearch({ ...box6x9, height }, wordSearchSpec(puzzle15), {});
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
    const { page, outcome } = await draw(puzzle15, { mode: 'answer', answerStyle: 'capsule', wordBank: false });
    if (!outcome.ok) throw new Error(outcome.error);
    const { grid, cell } = outcome.layout;
    const capsules = page.elements.filter((e) => e.kind === 'path' && e.role === 'answer');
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

  it('draws the capsules in the 60% shade, at least 1 pt, and found letters in semibold black', async () => {
    for (const largePrint of [false, true]) {
      const result = largePrint ? sampleWordSearch({ seed: 3, size: 12, difficulty: 'hard', count: 10 }) : puzzle15;
      const { page, outcome } = largePrint
        ? await draw(result, { mode: 'answer', answerStyle: 'capsule', largePrint }, box85x11, '8.5x11')
        : await draw(result, { mode: 'answer', answerStyle: 'capsule' });
      if (!outcome.ok) throw new Error(outcome.error);
      const style = largePrint ? WORD_SEARCH_STYLES.largePrint : WORD_SEARCH_STYLES.standard;
      const capsules = page.elements.filter((e) => e.kind === 'path' && e.role === 'answer');
      expect(capsules).toHaveLength(result.placements.length);
      expect(style.answerWidth).toBeGreaterThanOrEqual(1);
      for (const c of capsules) expect(c.kind === 'path' && c.stroke).toEqual({ width: style.answerWidth, shade: ANSWER_SHADE });
      const found = new Set(result.placements.flatMap((p) => p.cells.map((c) => `${c.row},${c.col}`)));
      const size = result.grid.length;
      const letters = texts(page.elements).filter((e) => e.text.length === 1 && e.bbox.y >= outcome.layout.grid.y - 1);
      expect(letters).toHaveLength(size * size);
      letters.forEach((e, i) => {
        const key = `${Math.floor(i / size)},${i % size}`;
        expect(e.font, key).toBe(found.has(key) ? style.fonts.answerLetters : style.fonts.letters);
        expect(e.shade).toBe(SHADES.black);
      });
      expect(elementProblems(page.elements, largePrint ? box85x11 : box6x9, { largePrint })).toEqual([]);
    }
  });

  it('line style: one round-capped grey line per word through its letter centres, under the letters', async () => {
    for (const largePrint of [false, true]) {
      const result = largePrint ? sampleWordSearch({ seed: 3, size: 12, difficulty: 'hard', count: 10 }) : puzzle15;
      const box = largePrint ? box85x11 : box6x9;
      const { page, outcome } = await draw(result, { mode: 'answer', answerStyle: 'line', largePrint }, box, largePrint ? '8.5x11' : '6x9');
      if (!outcome.ok) throw new Error(outcome.error);
      const style = largePrint ? WORD_SEARCH_STYLES.largePrint : WORD_SEARCH_STYLES.standard;
      const { grid, cell } = outcome.layout;
      const marks = answerMarks(outcome.layout, result.placements, 'line');
      expect(marks).toHaveLength(result.placements.length);
      const width = Math.max(style.answerLine.minWidth, style.answerLine.ratio * cell);
      const lines = page.elements.filter((e) => e.kind === 'path' && e.role === 'answer');
      expect(lines).toHaveLength(result.placements.length);
      for (const l of lines) expect(l.kind === 'path' && l.stroke).toEqual({ width, shade: ANSWER_SHADE });
      result.placements.forEach((p, i) => {
        const mark = marks[i]!;
        if (mark.shape !== 'line') throw new Error('expected a line');
        const centre = (c: { row: number; col: number }) => ({ x: grid.x + (c.col + 0.5) * cell, y: grid.y + grid.height - (c.row + 0.5) * cell });
        const first = centre(p.cells[0]!);
        const last = centre(p.cells.at(-1)!);
        const length = Math.hypot(last.x - first.x, last.y - first.y);
        // Past the first and last letters by `extend` cells, on the word's own line.
        expect(Math.hypot(mark.to.x - mark.from.x, mark.to.y - mark.from.y)).toBeCloseTo(length + 2 * style.answerLine.extend * cell, 6);
        const cross = (q: { x: number; y: number }) => (last.x - first.x) * (q.y - first.y) - (last.y - first.y) * (q.x - first.x);
        expect(cross(mark.from) / length).toBeCloseTo(0, 6);
        expect(cross(mark.to) / length).toBeCloseTo(0, 6);
        // Inside the grid, round caps included.
        const b = lines[i]!.bbox;
        expect(b.x).toBeGreaterThanOrEqual(grid.x);
        expect(b.y).toBeGreaterThanOrEqual(grid.y);
        expect(b.x + b.width).toBeLessThanOrEqual(grid.x + grid.width);
        expect(b.y + b.height).toBeLessThanOrEqual(grid.y + grid.height);
      });
      // Every line comes before the first grid letter, so the letters sit on top.
      const firstLetter = page.elements.findIndex((e) => e.kind === 'text' && e.text.length === 1);
      const lastLine = page.elements.findLastIndex((e) => e.role === 'answer');
      expect(lastLine).toBeLessThan(firstLetter);
      expect(elementProblems(page.elements, box, { largePrint })).toEqual([]);
    }
  });

  it('uses lines as the default answer style', async () => {
    const plain = await draw(puzzle15, { mode: 'answer' });
    const line = await draw(puzzle15, { mode: 'answer', answerStyle: 'line' });
    expect(plain.page.elements).toEqual(line.page.elements);
  });

  it('line width scales with the cell, never under 1 pt, and stays thinner than a letter is tall', () => {
    for (const style of Object.values(WORD_SEARCH_STYLES)) {
      expect(style.answerLine.minWidth).toBeGreaterThanOrEqual(1);
      expect(style.answerLine.ratio).toBeGreaterThanOrEqual(0.12);
      expect(style.answerLine.ratio).toBeLessThanOrEqual(0.18);
      // Line plus round cap stay inside the end cells.
      expect(style.answerLine.extend + style.answerLine.ratio / 2).toBeLessThan(0.5);
    }
  });

  it('keeps every letter in the regular grid font in puzzle mode', async () => {
    const { page } = await draw(puzzle15, { wordBank: false });
    expect(new Set(texts(page.elements).map((e) => e.font))).toEqual(new Set([WORD_SEARCH_STYLES.standard.fonts.letters]));
  });

  it('narrows diagonal capsules so parallel diagonal neighbours stay apart, even at the smallest cell', () => {
    for (const style of Object.values(WORD_SEARCH_STYLES)) {
      expect(style.answerRadiusDiagonal).toBeLessThan(style.answerRadius);
      const smallestCell = style.minLetterSize / style.letterRatio;
      // Neighbouring parallel diagonals' centre lines are √2/2 cells apart; their outlines must not touch.
      const outerEdges = 2 * style.answerRadiusDiagonal * smallestCell + style.answerWidth;
      expect(outerEdges).toBeLessThan((Math.SQRT2 / 2) * smallestCell);
    }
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
    expect(texts(page.elements)[0]).toMatchObject({ text: 'Puzzle 4', font: 'atkinson-bold' });
    expect(elementProblems(page.elements, box85x11, { largePrint: true })).toEqual([]);
  });

  it('sets the large-print word bank at 16 pt or more, never smaller', async () => {
    expect(WORD_SEARCH_STYLES.largePrint.bank.minSize).toBeGreaterThanOrEqual(LARGE_PRINT_MIN_FONT_PT);
    const small = sampleWordSearch({ seed: 3, size: 12, difficulty: 'easy', count: 12 });
    const { page, outcome } = await draw(small, { largePrint: true, puzzleNumber: 4 }, box85x11, '8.5x11');
    if (!outcome.ok) throw new Error(outcome.error);
    expect(outcome.layout.bank!.size).toBeGreaterThanOrEqual(LARGE_PRINT_MIN_FONT_PT);
    expect(elementProblems(page.elements, box85x11, { largePrint: true })).toEqual([]);
  });

  it('refuses a large-print page whose word bank cannot fit at 16 pt, and draws nothing', async () => {
    const result = sampleWordSearch({ seed: 9, size: 12, difficulty: 'easy', count: 12 });
    const narrow = { ...box6x9, width: 40 };
    const { page, outcome } = await draw(result, { largePrint: true }, narrow);
    expect(outcome).toEqual({ ok: false, code: 'doesnt-fit', error: expect.stringMatching(/16\u00A0pt/), largest: null });
    expect(page.elements).toEqual([]);
  });

  it('refuses a large-print grid that cannot reach 16 pt, suggesting a size, and draws nothing', async () => {
    const big = sampleWordSearch({ seed: 5, size: 25, difficulty: 'hard' });
    const { page, outcome } = await draw(big, { largePrint: true }, box6x9);
    expect(outcome).toEqual({
      ok: false,
      code: 'doesnt-fit',
      error: expect.stringMatching(/25 × 25.*large print.*16\u00A0pt.*\d+ × \d+ or smaller/),
      largest: { rows: expect.any(Number), cols: expect.any(Number) },
    });
    expect(page.elements).toEqual([]);
  });

  describe('jumbo print (minLetterPt, maxLetterPt, minBankPt)', () => {
    const jumbo = { largePrint: true, ...JUMBO_PRINT } as const;
    const tenByTen = sampleWordSearch({ seed: 21, size: 10, difficulty: 'easy', count: 10 });
    const eightByEight = sampleWordSearch({ seed: 21, size: 8, difficulty: 'easy', count: 6 });

    it.each(['letter', 'a4'] as const)('sets an 8 × 8 grid’s letters at 36 to 40 pt and the word bank at 18 pt or more on %s', async (pageSize) => {
      const { size, box } = printableLayout(pageSize, { page: 1, credit: true, largePrint: true });
      for (const mode of ['puzzle', 'answer'] as const) {
        const doc = await createDocument({ title: 'T', author: 'A', creationDate: FIXED_DATE, fonts, record: true });
        const page = addPageOfSize(doc, size);
        const outcome = drawWordSearch(page, box, eightByEight, { ...jumbo, mode, title: 'Birds' });
        if (!outcome.ok) throw new Error(outcome.error);
        expect(outcome.layout.letterSize).toBeGreaterThanOrEqual(JUMBO_PRINT.minLetterPt);
        expect(outcome.layout.letterSize).toBeLessThanOrEqual(JUMBO_PRINT.maxLetterPt + 1e-9);
        expect(outcome.layout.bank!.size).toBeGreaterThanOrEqual(JUMBO_PRINT.minBankPt);
        expect(elementProblems(page.elements, box, { largePrint: true, minText: { letters: 36, other: 18 } })).toEqual([]);
        expect(texts(page.elements).every((e) => e.kind === 'text' && e.font.startsWith('atkinson'))).toBe(true);
      }
    });

    it('raises the cell cap only when asked: plain large print keeps an 8 × 8 grid at its 54 pt cell', () => {
      const spec = wordSearchSpec(eightByEight);
      const plain = fitWordSearch(box85x11, spec, { largePrint: true });
      if (!plain.ok) throw new Error(plain.error);
      expect(plain.layout.cell).toBe(WORD_SEARCH_STYLES.largePrint.maxCell);
      const big = fitWordSearch(box85x11, spec, jumbo);
      if (!big.ok) throw new Error(big.error);
      expect(big.layout.letterSize).toBeCloseTo(JUMBO_PRINT.maxLetterPt, 9);
    });

    it('refuses a grid that cannot reach 36 pt, naming the largest that can, and draws nothing', async () => {
      const { box } = printableLayout('a4', { page: 1, credit: true, largePrint: true });
      expect(fitWordSearch(box, wordSearchSpec(tenByTen), { largePrint: true }).ok).toBe(true);
      const { page, outcome } = await draw(tenByTen, jumbo, box, '8.5x11');
      expect(outcome).toEqual({
        ok: false,
        code: 'doesnt-fit',
        error: expect.stringMatching(/10 × 10.*under the 36\u00A0pt minimum.*8 × 8 or smaller/),
        largest: { rows: expect.any(Number), cols: expect.any(Number) },
      });
      expect(page.elements).toEqual([]);
      const { rows, cols } = outcome.largest!;
      const words = wordSearchSpec(tenByTen).words;
      expect(fitWordSearch(box, { rows, cols, words }, jumbo).ok).toBe(true);
      expect(fitWordSearch(box, { rows: rows + 1, cols, words }, jumbo).ok).toBe(false);
    });

    it('refuses a word bank that only fits under 18 pt', () => {
      // A box as wide as the longest word at 17 pt: large print sets the bank there, jumbo can't.
      const words = wordSearchSpec(tenByTen).words;
      const narrow = { ...box85x11, width: Math.max(...words.map((w) => measureText(fontMetrics('atkinson-regular'), w, 17))) + 0.5 };
      const spec = { rows: 10, cols: 10, words };
      expect(fitWordSearch(narrow, spec, { largePrint: true })).toMatchObject({ ok: false, error: expect.not.stringMatching(/word list/) });
      expect(fitWordSearch(narrow, spec, jumbo)).toMatchObject({ ok: false, error: expect.stringMatching(/word list is too wide.*18 pt/) });
    });

    it('never lowers the large-print minimums', () => {
      const spec = wordSearchSpec(tenByTen);
      expect(fitWordSearch(box85x11, spec, { largePrint: true, minLetterPt: 8, maxLetterPt: 8, minBankPt: 8 })).toEqual(fitWordSearch(box85x11, spec, { largePrint: true }));
    });

    it('is flagged by the harness when a grid letter falls under the jumbo minimum', async () => {
      const { page, outcome } = await draw(tenByTen, { largePrint: true }, box6x9);
      if (!outcome.ok) throw new Error(outcome.error);
      expect(outcome.layout.letterSize).toBeLessThan(24);
      expect(elementProblems(page.elements, box6x9, { largePrint: true, minText: { letters: 24, other: 18 } })).toContainEqual(
        expect.stringMatching(/^text "[A-Z]" is [\d.]+ pt, under 24 pt for jumbo print$/),
      );
    });
  });

  it('gives the same drawing and the same bytes for the same input', async () => {
    const options = { mode: 'answer' as const, puzzleNumber: 9, title: 'Animals', gridLines: true };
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

describe('fitWordSearch', () => {
  const words = puzzle15.placements.map((p) => p.display);

  it('gives the letter size a grid would get, in the same layout the renderer draws', async () => {
    for (const options of [{ puzzleNumber: 1 }, { largePrint: true, puzzleNumber: 2 }, { mode: 'answer' as const, title: 'Animals' }]) {
      const fit = fitWordSearch(box85x11, wordSearchSpec(puzzle15), options);
      const { outcome } = await draw(puzzle15, options, box85x11, '8.5x11');
      expect(fit).toEqual(outcome);
      expect(fit.ok && fit.layout.letterSize).toBeGreaterThan(0);
    }
  });

  it('names the largest grid that fits: one row or column more does not', () => {
    for (const [box, largePrint] of [
      [box6x9, false],
      [box6x9, true],
      [box85x11, true],
    ] as const) {
      const { largest } = fitWordSearch(box, { rows: 10, cols: 10, words }, { largePrint, puzzleNumber: 1 });
      expect(largest).not.toBeNull();
      const { rows, cols } = largest!;
      expect(fitWordSearch(box, { rows, cols, words }, { largePrint, puzzleNumber: 1 }).ok).toBe(true);
      expect(fitWordSearch(box, { rows: rows + 1, cols, words }, { largePrint, puzzleNumber: 1 }).ok).toBe(false);
      expect(fitWordSearch(box, { rows, cols: cols + 1, words }, { largePrint, puzzleNumber: 1 }).ok).toBe(false);
    }
  });

  it('agrees with the renderer for grid sizes 10–25 on 5 × 8, standard and large print', async () => {
    const box5x8 = contentBox({ trim: getTrim('5x8'), pageCount: 120, pageNumber: 1, bleed: false });
    for (const largePrint of [false, true]) {
      for (let size = 10; size <= 25; size += 3) {
        const result = sampleWordSearch({ seed: size, size, count: 12 });
        const fit = fitWordSearch(box5x8, wordSearchSpec(result), { largePrint, puzzleNumber: size });
        const { outcome, page } = await draw(result, { largePrint, puzzleNumber: size }, box5x8, '5x8');
        expect(fit, `${size} ${largePrint}`).toEqual(outcome);
        if (outcome.ok) expect(elementProblems(page.elements, box5x8, { largePrint })).toEqual([]);
      }
    }
  });
});
