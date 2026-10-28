import { describe, expect, it } from 'vitest';
import { createDocument, fontMetrics, renderPrintable } from '@lib/pdf';
import { generateWordSearch } from '@lib/puzzles';
import { loadFontBytes } from '../pdf/__tests__/harness';
import { svgPath, wordSearchPage, type WordSearchPageOptions } from './wordsearch-page';

const result = generateWordSearch({
  words: ['Elephant', 'Giraffe', 'Zebra', 'Lion', 'Tiger', 'Monkey', 'Kangaroo', 'Penguin', 'Café'],
  size: 13,
  directions: ['E', 'S', 'SE', 'NE', 'W', 'N', 'NW', 'SW'],
  seed: 11,
});
const fonts = loadFontBytes();

/** What the PDF writer records for the same printable: text items and answer marks per page. */
async function pdfPages(options: Omit<WordSearchPageOptions, 'mode'>) {
  const doc = await createDocument({ title: 'T', author: 'A', fonts, record: true, creationDate: new Date(0) });
  return renderPrintable(doc, {
    kind: 'wordsearch',
    result,
    answerStyle: options.answerStyle ?? 'line',
    pageSize: options.pageSize,
    includeAnswerPage: true,
    largePrint: options.largePrint,
    title: options.title,
    ...(options.credit !== null && { credit: options.credit }),
  });
}

describe('wordSearchPage', () => {
  it.each([
    { pageSize: 'letter', largePrint: false, title: 'Animals', credit: null, answerStyle: 'capsule' },
    { pageSize: 'a4', largePrint: true, title: 'Animals', credit: true, answerStyle: 'line' },
    { pageSize: '6x9', largePrint: false, title: '', credit: null, answerStyle: 'line' },
  ] as const)('matches the PDF page for page: every letter, word and line in place ($pageSize)', async (options) => {
    const pages = await pdfPages(options);
    for (const [i, mode] of (['puzzle', 'answer'] as const).entries()) {
      const model = wordSearchPage(result, { ...options, mode });
      if (!model.ok) throw new Error(model.error);
      const { page } = model;
      const pdf = pages[i]!.page;
      const pdfTexts = pdf.elements.filter((e) => e.kind === 'text');
      expect(page.texts.map((t) => t.text)).toEqual(pdfTexts.map((e) => e.text));
      page.texts.forEach((t, k) => {
        const e = pdfTexts[k]!;
        if (e.kind !== 'text') return;
        expect(t.font, t.text).toBe(e.font);
        expect(t.size).toBeCloseTo(e.size, 6);
        const pdfX = t.anchor === 'middle' ? e.bbox.x + e.bbox.width / 2 : e.bbox.x;
        expect(t.x, t.text).toBeCloseTo(pdfX, 2);
        expect(t.y, t.text).toBeCloseTo(page.height - (e.bbox.y - fontMetrics(e.font).descent * e.size), 2);
      });
      // Every text item in the PDF's fill (all black: found letters change weight, not colour).
      expect(page.texts.map((t) => t.shade)).toEqual(pdfTexts.map((e) => e.kind === 'text' && e.shade));
      // The grid letters, row by row, are the engine's grid.
      const letters = page.texts.filter((t) => t.role === 'letter').map((t) => t.text);
      expect(letters).toEqual(result.grid.flat());
      expect(page.marks).toHaveLength(mode === 'answer' ? result.placements.length : 0);
      expect(pdf.elements.filter((e) => e.role === 'answer')).toHaveLength(page.marks.length);
    }
  });

  it('draws the found letters in the answer font, the rest in the grid font', () => {
    const model = wordSearchPage(result, { pageSize: 'letter', largePrint: false, title: 'A', credit: null, mode: 'answer' });
    if (!model.ok) throw new Error(model.error);
    const fontsUsed = new Set(model.page.texts.filter((t) => t.role === 'letter').map((t) => t.font));
    expect(fontsUsed).toEqual(new Set(['geist-medium', 'geist-semibold']));
  });

  it('refuses a page the PDF would refuse', () => {
    const big = generateWordSearch({ words: ['Cat'], size: 25, directions: ['E'], seed: 1 });
    expect(wordSearchPage(big, { pageSize: '5x8', largePrint: true, title: '', credit: null, mode: 'puzzle' })).toMatchObject({ ok: false, error: expect.stringMatching(/doesn’t fit/) });
  });

  it('flips path commands into SVG coordinates', () => {
    expect(svgPath([{ op: 'M', x: 1, y: 10 }, { op: 'L', x: 2, y: 0 }, { op: 'C', x1: 0, y1: 1, x2: 2, y2: 3, x: 4, y: 5 }, { op: 'Z' }], 10)).toBe('M1 0L2 10C0 9 2 7 4 5Z');
  });
});
