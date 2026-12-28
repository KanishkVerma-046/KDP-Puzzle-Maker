import { describe, expect, it } from 'vitest';
import { PAPERBACK_TRIMS } from '@lib/kdp';
import { createDocument, creditDefault, exportPrintable, fitNonogramPage, LARGE_PRINT_MIN_FONT_PT, printableFonts, printableLayout, renderPrintable, SHEET_COUNTS, type SheetCount } from '@lib/pdf';
import { generateNonogram, NONOGRAM_SIZES, pickPictures, type NonogramSize } from '@lib/puzzles';
import { elementProblems, inspectPdf, loadFontBytes, pdfProblems } from './__tests__/harness';

const FIXED_DATE = new Date('2026-01-01T00:00:00Z');
const fonts = loadFontBytes();
const set = (count: number, size: NonogramSize) => pickPictures(size, count, 3).map((picture, i) => generateNonogram({ size, picture, seed: i }));
const PAGE_SIZES = ['letter', 'a4', ...PAPERBACK_TRIMS.trims.map((t) => t.id)];

function fit(pageSize: string, size: NonogramSize, perPage: SheetCount, largePrint: boolean) {
  const { box } = printableLayout(pageSize, { page: 1, credit: creditDefault(pageSize), largePrint });
  return fitNonogramPage(box, { mode: 'puzzle', largePrint, title: 'Nonograms', perPage, total: 8, first: 0, size, named: true });
}

async function render(pageSize: string, size: NonogramSize, perPage: SheetCount, largePrint: boolean, count: number) {
  const doc = await createDocument({ title: 'T', author: 'A', creationDate: FIXED_DATE, fonts, record: true });
  return renderPrintable(doc, { kind: 'nonogram', results: set(count, size), perPage, pageSize, includeAnswerPage: true, largePrint, title: 'Nonograms' });
}

describe('nonogram pages', () => {
  it('fit every size on Letter, and the smallest on every page size', () => {
    for (const size of NONOGRAM_SIZES) expect(fit('letter', size, 1, false).ok, `${size}`).toBe(true);
    for (const pageSize of PAGE_SIZES) expect(fit(pageSize, 10, 1, false).ok, pageSize).toBe(true);
    expect(fit('letter', 15, 1, true).ok).toBe(true);
    expect(fit('letter', 20, 1, true)).toMatchObject({ ok: false, error: 'A 20 × 20 grid and its numbers don’t fit this page.' });
  });

  it('keep every element inside the page box, at every size that fits', async () => {
    for (const pageSize of ['letter', '5x8', '8.5x11']) {
      for (const size of NONOGRAM_SIZES) {
        for (const perPage of SHEET_COUNTS) {
          for (const largePrint of [false, true]) {
            if (!fit(pageSize, size, perPage, largePrint).ok) continue;
            for (const { page, content } of await render(pageSize, size, perPage, largePrint, Math.min(perPage + 1, 7))) {
              expect(elementProblems(page.elements!, content, { largePrint }), `${pageSize} ${size} ${perPage} ${largePrint}`).toEqual([]);
            }
          }
        }
      }
    }
  }, 30_000);

  it('name the picture on the answer page only', async () => {
    const [first, second, third, fourth] = await render('letter', 10, 2, false, 3);
    const texts = (page: typeof first) => page!.page.elements!.flatMap((e) => (e.kind === 'text' ? [e] : []));
    const names = set(3, 10).map((r) => r.name!);
    const puzzleText = [...texts(first), ...texts(second)].map((t) => t.text).join('|');
    for (const name of names) expect(puzzleText).not.toContain(name);
    expect([...texts(third), ...texts(fourth)].map((t) => t.text)).toEqual(expect.arrayContaining(names.map((name, i) => `Puzzle ${i + 1}: ${name}`)));
    const [large] = await render('letter', 10, 1, true, 2);
    for (const t of texts(large).filter((t) => t.role !== 'credit')) expect(t.size).toBeGreaterThanOrEqual(LARGE_PRINT_MIN_FONT_PT);
  });

  it('export a PDF with the answer pages after the puzzle pages', async () => {
    const options = { kind: 'nonogram', results: set(3, 10), perPage: 2, pageSize: '6x9', includeAnswerPage: true, largePrint: false, creationDate: FIXED_DATE } as const;
    const needed = printableFonts('nonogram', { largePrint: false, includeAnswerPage: true, credit: false });
    const bytes = await exportPrintable({ ...options, fonts: Object.fromEntries(needed.map((id) => [id, fonts[id]!])) });
    const pdf = await inspectPdf(bytes);
    expect(pdf.title).toBe('Nonogram');
    expect(pdfProblems(pdf, Array.from({ length: 4 }, () => ({ width: 432, height: 648 })))).toEqual([]);
  });
});
