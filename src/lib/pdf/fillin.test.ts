import { describe, expect, it } from 'vitest';
import { PAPERBACK_TRIMS } from '@lib/kdp';
import {
  createDocument,
  creditDefault,
  exportPrintable,
  fitFillinPage,
  LARGE_PRINT_MIN_FONT_PT,
  printableFonts,
  printableLayout,
  renderPrintable,
  SHEET_COUNTS,
  type SheetCount,
} from '@lib/pdf';
import { FILLIN_SIZES, generateFillin, type FillinSize } from '@lib/puzzles';
import { elementProblems, inspectPdf, loadFontBytes, pdfProblems } from './__tests__/harness';

const FIXED_DATE = new Date('2026-01-01T00:00:00Z');
const fonts = loadFontBytes();
const set = (puzzles: number, size: FillinSize) => Array.from({ length: puzzles }, (_, i) => generateFillin({ size, seed: 40 + i }));

const PAGE_SIZES = ['letter', 'a4', ...PAPERBACK_TRIMS.trims.map((t) => t.id)];

function fit(pageSize: string, size: FillinSize, perPage: SheetCount, largePrint: boolean) {
  const { box } = printableLayout(pageSize, { page: 1, credit: creditDefault(pageSize), largePrint });
  return fitFillinPage(box, { mode: 'puzzle', largePrint, title: 'Number fill-in', perPage, total: 8, first: 0, size });
}

async function render(pageSize: string, size: FillinSize, perPage: SheetCount, largePrint: boolean, puzzles = perPage + 1) {
  const doc = await createDocument({ title: 'T', author: 'A', creationDate: FIXED_DATE, fonts, record: true });
  return renderPrintable(doc, { kind: 'fillin', results: set(puzzles, size), perPage, pageSize, includeAnswerPage: true, largePrint, title: 'Number fill-in' });
}

describe('number fill-in pages', () => {
  it('fit the smallest grid on every page size, large print on all but the smallest trim', () => {
    for (const pageSize of PAGE_SIZES) {
      expect(fit(pageSize, 9, 1, false).ok, pageSize).toBe(true);
      expect(fit(pageSize, 9, 1, true).ok, `${pageSize} large`).toBe(pageSize !== '5.06x7.81');
    }
    for (const size of FILLIN_SIZES) expect(fit('letter', size, 1, false).ok, `${size}`).toBe(true);
    for (const size of [9, 11, 13] as const) expect(fit('letter', size, 1, true).ok, `${size} large`).toBe(true);
  });

  it('refuse what can’t keep its squares and text large enough', () => {
    expect(fit('5x8', 17, 1, true)).toMatchObject({ ok: false, error: 'A 17 × 17 grid and its numbers don’t fit this page.' });
    expect(fit('5x8', 13, 4, false).ok).toBe(false);
  });

  // Every layout the fit check accepts, drawn with real puzzles of the fullest kind.
  it('keep every element inside the page box, at every size that fits', async () => {
    for (const pageSize of ['letter', 'a4', '5x8', '6x9', '8.5x11']) {
      for (const size of [9, 13, 17] as const) {
        for (const perPage of SHEET_COUNTS) {
          for (const largePrint of [false, true]) {
            if (!fit(pageSize, size, perPage, largePrint).ok) continue;
            const pages = await render(pageSize, size, perPage, largePrint);
            expect(pages).toHaveLength(4);
            for (const { page, content } of pages) {
              expect(elementProblems(page.elements!, content, { largePrint }), `${pageSize} ${size} ${perPage} ${largePrint}`).toEqual([]);
            }
          }
        }
      }
    }
  }, 30_000);

  it('list every number once on the puzzle page and put every digit on the answer page', async () => {
    const results = set(2, 11);
    const [first, , answer] = await render('letter', 11, 1, true, 2);
    const texts = (page: typeof first) => page!.page.elements!.flatMap((e) => (e.kind === 'text' ? [e] : []));
    const listed = texts(first).map((t) => t.text);
    for (const { number } of results[0]!.entries) expect(listed.filter((t) => t === number)).toHaveLength(1);
    const digits = texts(answer).filter((t) => t.role === 'answer');
    expect(digits).toHaveLength(results[0]!.rows.join('').replaceAll('.', '').length);
    for (const t of texts(first).filter((t) => t.role !== 'credit')) expect(t.size).toBeGreaterThanOrEqual(LARGE_PRINT_MIN_FONT_PT);
  });

  it('export a PDF with the answer pages after the puzzle pages', async () => {
    const options = { kind: 'fillin', results: set(3, 9), perPage: 2, pageSize: '6x9', includeAnswerPage: true, largePrint: false, creationDate: FIXED_DATE } as const;
    const needed = printableFonts('fillin', { largePrint: false, includeAnswerPage: true, credit: false });
    const bytes = await exportPrintable({ ...options, fonts: Object.fromEntries(needed.map((id) => [id, fonts[id]!])) });
    const pdf = await inspectPdf(bytes);
    expect(pdf.title).toBe('Number fill-in');
    expect(pdfProblems(pdf, Array.from({ length: 4 }, () => ({ width: 432, height: 648 })))).toEqual([]);
  });
});
