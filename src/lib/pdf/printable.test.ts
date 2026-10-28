import { describe, expect, it } from 'vitest';
import { site } from '@config/site';
import { contentBox, getTrim, inToPt, mmToIn } from '@lib/kdp';
import {
  createDocument,
  exportPrintable,
  pageSizePt,
  PdfFitError,
  printableFonts,
  printableLayout,
  renderPrintable,
  type PrintableInput,
} from '@lib/pdf';
import { generateMaze, generateSudoku } from '@lib/puzzles';
import { elementProblems, inspectPdf, loadFontBytes, pdfProblems } from './__tests__/harness';
import { sampleWordSearch } from './__tests__/wordsearch-fixtures';

const FIXED_DATE = new Date('2026-01-01T00:00:00Z');
const fonts = loadFontBytes();
const CREDIT = `Made with ${site.name} · ${new URL(site.url).host}`;

const inputs: PrintableInput[] = [
  { kind: 'wordsearch', result: sampleWordSearch({ seed: 4, size: 15, count: 15 }) },
  { kind: 'sudoku', results: [generateSudoku({ difficulty: 'medium', seed: 4 })], difficultyLabel: 'Medium' },
  { kind: 'maze', results: [generateMaze({ cols: 20, rows: 26, algorithm: 'wilson', seed: 4 })], minCellSizeIn: 0.15 },
];

async function render(input: PrintableInput, options: Partial<Parameters<typeof renderPrintable>[1]> = {}) {
  const doc = await createDocument({ title: 'T', author: 'A', creationDate: FIXED_DATE, fonts, record: true });
  const pages = renderPrintable(doc, { pageSize: 'letter', includeAnswerPage: true, largePrint: false, title: 'Animals', ...options, ...input });
  return { doc, pages };
}

describe('printableLayout', () => {
  it('uses Letter and A4 with 0.5 in margins on every side', () => {
    const letter = printableLayout('letter', { page: 1, credit: false, largePrint: false });
    expect(letter.size).toEqual({ width: 612, height: 792 });
    expect(letter.box).toEqual({ x: 36, y: 36, width: 540, height: 720 });
    const a4 = printableLayout('a4', { page: 1, credit: false, largePrint: false });
    expect(a4.size).toEqual({ width: inToPt(mmToIn(210)), height: inToPt(mmToIn(297)) });
    expect(a4.box).toEqual({ x: 36, y: 36, width: a4.size.width - 72, height: a4.size.height - 72 });
  });

  it('uses the KDP trim and its content box for a trim id, the gutter on the inside of each page', () => {
    const trim = getTrim('6x9');
    const right = printableLayout('6x9', { page: 1, credit: false, largePrint: false });
    const left = printableLayout('6x9', { page: 2, credit: false, largePrint: false });
    expect(right.size).toEqual(pageSizePt({ trim, bleed: false }));
    for (const [layout, pageNumber] of [
      [right, 1],
      [left, 2],
    ] as const) {
      const { x, y, width, height } = contentBox({ trim, pageCount: 24, pageNumber, bleed: false });
      expect(layout.box).toEqual({ x, y, width, height });
    }
  });

  it('keeps a band at the bottom for the credit line', () => {
    const plain = printableLayout('letter', { page: 1, credit: false, largePrint: false });
    const credited = printableLayout('letter', { page: 1, credit: true, largePrint: false });
    expect(credited.box.y).toBeGreaterThan(plain.box.y);
    expect(credited.box.y + credited.box.height).toBe(plain.box.y + plain.box.height);
    expect(credited.credit).toMatchObject({ text: CREDIT });
  });
});

describe('renderPrintable', () => {
  it.each(inputs.map((i) => [i.kind, i] as const))('%s: puzzle and answer pages pass every check, on Letter, A4 and the trims', { timeout: 30_000 }, async (_, input) => {
    for (const pageSize of ['letter', 'a4', '8.5x11', '8x10', '6x9', '5x8']) {
      for (const largePrint of [false, true]) {
        const options = { pageSize, largePrint, ...(input.kind === 'maze' && largePrint && { title: 'Maze' }) };
        let result;
        try {
          result = await render(input, options);
        } catch (e) {
          // Large print on a small trim may not fit; the error says so and nothing else goes wrong.
          expect(e, `${pageSize} ${largePrint}`).toBeInstanceOf(PdfFitError);
          continue;
        }
        const { doc, pages } = result;
        expect(pages).toHaveLength(2);
        for (const { page, box, content } of pages) {
          expect(elementProblems(page.elements, content, { largePrint }), `${pageSize} ${largePrint}`).toEqual([]);
          const puzzle = page.elements.filter((e) => e.role !== 'credit');
          expect(elementProblems(puzzle, box, { largePrint }), `${pageSize} ${largePrint}`).toEqual([]);
        }
        expect(pages[0]!.page.elements.some((e) => e.role === 'answer')).toBe(false);
        expect(pages[1]!.page.elements.some((e) => e.role === 'answer')).toBe(true);
        const pdf = await inspectPdf(await doc.save());
        const size = printableLayout(pageSize, { page: 1, credit: false, largePrint }).size;
        expect(pdfProblems(pdf, [size, size])).toEqual([]);
      }
    }
  });

  it('adds the credit line by default on Letter and A4, not on KDP trims, and on request', async () => {
    const credits = async (options: object) =>
      (await render(inputs[1]!, options)).pages.map(({ page }) => page.elements.filter((e) => e.role === 'credit'));
    for (const pageSize of ['letter', 'a4']) {
      const [puzzle, answer] = await credits({ pageSize });
      for (const lines of [puzzle!, answer!]) {
        expect(lines).toHaveLength(1);
        expect(lines[0]).toMatchObject({ kind: 'text', text: CREDIT });
        expect(lines[0]!.kind === 'text' && lines[0]!.size).toBeGreaterThanOrEqual(7);
      }
    }
    expect((await credits({ pageSize: '6x9' })).flat()).toEqual([]);
    expect((await credits({ pageSize: '6x9', credit: true })).flat()).toHaveLength(2);
    expect((await credits({ pageSize: 'letter', credit: false })).flat()).toEqual([]);
  });

  it('keeps the credit line small in large print, everything else at 16 pt or more', async () => {
    const { pages } = await render(inputs[0]!, { largePrint: true, pageSize: 'letter' });
    const credit = pages[0]!.page.elements.find((e) => e.role === 'credit');
    expect(credit).toMatchObject({ kind: 'text', font: 'atkinson-regular' });
    expect(credit!.kind === 'text' && credit!.size).toBeLessThan(16);
    expect(elementProblems(pages[0]!.page.elements, pages[0]!.content, { largePrint: true })).toEqual([]);
  });

  it('passes the word search answer style to the answer page', async () => {
    const input = inputs[0]!;
    const capsule = await render({ ...input, answerStyle: 'capsule' } as PrintableInput);
    const line = await render({ ...input, answerStyle: 'line' } as PrintableInput);
    const marks = (pages: typeof line.pages) => pages[1]!.page.elements.filter((e) => e.role === 'answer');
    expect(marks(capsule.pages).every((e) => e.kind === 'path' && e.stroke!.width === 1)).toBe(true);
    expect(marks(line.pages)).toHaveLength(marks(capsule.pages).length);
    expect(marks(line.pages).every((e) => e.kind === 'path' && e.stroke!.width > 1)).toBe(true);
    expect(elementProblems(line.pages[1]!.page.elements, line.pages[1]!.content)).toEqual([]);
  });

  it('leaves the answer page out when asked', async () => {
    const { pages } = await render(inputs[2]!, { includeAnswerPage: false });
    expect(pages).toHaveLength(1);
  });

  it('throws a PdfFitError naming the problem when the puzzle cannot fit', async () => {
    const huge: PrintableInput = { kind: 'maze', results: [generateMaze({ cols: 60, rows: 80, algorithm: 'prim', seed: 1 })], minCellSizeIn: 0.4 };
    await expect(render(huge, { pageSize: '5x8' })).rejects.toThrow(/60 × 80 maze doesn’t fit/);
    await expect(render(huge, { pageSize: '5x8' })).rejects.toBeInstanceOf(PdfFitError);
  });
});

describe('exportPrintable', () => {
  it.each(inputs.map((i) => [i.kind, i] as const))('%s: byte-identical for the same input', async (_, input) => {
    const options = { pageSize: 'letter', includeAnswerPage: true, largePrint: false, title: 'Animals', fonts, creationDate: FIXED_DATE };
    const a = await exportPrintable({ ...options, ...input });
    const b = await exportPrintable({ ...options, ...input });
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThan(1000);
  });

  it('embeds only the fonts the page uses, subset, even when given all of them', async () => {
    for (const largePrint of [false, true]) {
      const bytes = await exportPrintable({ ...inputs[1]!, pageSize: 'a4', includeAnswerPage: true, largePrint, title: 'Sudoku', fonts, creationDate: FIXED_DATE });
      const pdf = await inspectPdf(bytes);
      const embedded = pdf.fonts.map((f) => f.baseFont.split('+')[1]).sort();
      const wanted = printableFonts('sudoku', { largePrint, includeAnswerPage: true, credit: true });
      expect(embedded).toHaveLength(wanted.length);
      expect(embedded.every((name) => name!.startsWith(largePrint ? 'AtkinsonHyperlegible' : 'Geist'))).toBe(true);
      expect(pdf.fonts.every((f) => f.subset && f.fontFile)).toBe(true);
    }
  });

  it('names the site in the metadata', async () => {
    const bytes = await exportPrintable({ ...inputs[0]!, pageSize: 'letter', includeAnswerPage: false, largePrint: false, title: 'Animals', fonts, creationDate: FIXED_DATE });
    expect(await inspectPdf(bytes)).toMatchObject({ title: 'Animals', author: site.name, producer: site.name });
  });
});
