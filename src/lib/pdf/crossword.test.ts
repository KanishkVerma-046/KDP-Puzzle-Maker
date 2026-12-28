import { describe, expect, it } from 'vitest';
import { createDocument, printableFonts, renderPrintable, type SheetCount } from '@lib/pdf';
import { PAPERBACK_TRIMS } from '@lib/kdp';
import { generateCrossword } from '@lib/puzzles';
import { checkEntries, crosswordJobItems, fits, parseEntries, CROSSWORD_DEFAULTS } from '@lib/tools/crossword';
import { SAMPLE_TEXT } from '@lib/tools/crossword-sample';
import { elementProblems, inspectPdf, loadFontBytes, pdfProblems } from './__tests__/harness';

const fonts = loadFontBytes();
const { words, clues, errors } = checkEntries(parseEntries(SAMPLE_TEXT), false);
const make = (puzzles: number, count = 12) =>
  crosswordJobItems({ words: count, puzzles, seed: 5 }, words).map((item, i) => generateCrossword({ ...item.options, seed: 100 + i }));

async function render(results: ReturnType<typeof make>, pageSize: string, perPage: SheetCount, largePrint: boolean) {
  const doc = await createDocument({ title: 'T', author: 'A', creationDate: new Date('2026-01-01T00:00:00Z'), fonts, record: true });
  const pages = renderPrintable(doc, { kind: 'crossword', results, clues, perPage, pageSize, includeAnswerPage: true, largePrint, title: 'In the garden' });
  return { doc, pages };
}

const fitsPage = (results: ReturnType<typeof make>, pageSize: string, perPage: 1 | 2 | 4, largePrint: boolean) =>
  fits({ ...CROSSWORD_DEFAULTS, pageSize, perPage, largePrint }, results, clues);

describe('crossword pages', () => {
  it('the sample is complete', () => {
    expect(errors).toEqual([]);
    expect(make(1)[0]!.unplaced).toEqual([]);
  });

  it('pass the KDP checks wherever the fit check says they fit, and Letter fits', async () => {
    const results = make(2, 8);
    let drawn = 0;
    for (const pageSize of ['letter', 'a4', ...PAPERBACK_TRIMS.trims.map((t) => t.id)]) {
      for (const largePrint of [false, true]) {
        for (const perPage of [1, 2, 4] as const) {
          if (!fitsPage(results, pageSize, perPage, largePrint)) continue;
          drawn++;
          const { pages } = await render(results, pageSize, perPage, largePrint);
          expect(pages).toHaveLength(perPage === 1 ? 4 : 2);
          for (const { page, content } of pages) expect(elementProblems(page.elements, content, { largePrint }), `${pageSize} ${perPage} ${largePrint}`).toEqual([]);
        }
      }
    }
    expect(drawn).toBeGreaterThan(20);
    for (const largePrint of [false, true]) expect(fitsPage(make(1), 'letter', 1, largePrint)).toBe(true);
  });

  it('writes a PDF whose answer letters are the words, with the fonts listed', async () => {
    const results = make(1);
    const { doc, pages } = await render(results, '8.5x11', 1, false);
    const bytes = await doc.save();
    expect(pdfProblems(await inspectPdf(bytes), Array.from({ length: 2 }, () => ({ width: 612, height: 792 })))).toEqual([]);
    const letters = pages[1]!.page.elements.filter((e) => e.kind === 'text' && e.role === 'answer');
    expect(letters).toHaveLength(results[0]!.rows.join('').replaceAll('.', '').length);
    expect(printableFonts('crossword', { largePrint: false, includeAnswerPage: true, credit: true })).toContain('geist-semibold');
  });
});
