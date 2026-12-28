import { describe, expect, it } from 'vitest';
import {
  createDocument,
  creditDefault,
  exportPrintable,
  fitScramblePage,
  printableFonts,
  printableLayout,
  renderPrintable,
  scramblePool,
  SHADES,
  SHEET_COUNTS,
  type Box,
  type DrawnElement,
  type ScrambleHint,
  type SheetCount,
} from '@lib/pdf';
import { generateScramble } from '@lib/puzzles';
import { PAPERBACK_TRIMS } from '@lib/kdp';
import { elementProblems, inspectPdf, loadFontBytes, pdfProblems } from './__tests__/harness';

const FIXED_DATE = new Date('2026-01-01T00:00:00Z');
const fonts = loadFontBytes();
const WORDS = ['Elephant', 'Giraffe', 'Kangaroo', 'Penguin', 'Dolphin', 'Ice cream', 'Zèbre', 'Tiger', 'Otter', 'Panda', 'Koala', 'Camel', 'Hippopotamus', 'Yak'];
const CLUES = Object.fromEntries(scramblePool(WORDS, 'none').map((w) => [w.word, 'A fairly long clue that has to wrap onto a second line in a narrow column']));

const set = (puzzles: number, count: number) =>
  Array.from({ length: puzzles }, (_, index) => generateScramble({ words: WORDS, count, deck: { seed: 5, index }, seed: 100 + index }));

describe('a puzzle with nothing to write on and no answer key', () => {
  it('is centred on its letters alone', () => {
    const pool = scramblePool(WORDS, 'none');
    const width = (answerPage: boolean) => {
      const fit = fitScramblePage({ x: 36, y: 36, width: 540, height: 720 }, pool, { mode: 'puzzle', largePrint: false, perPage: 1, total: 1, first: 0, count: 8, answerLines: false, answerPage });
      if (!fit.ok) throw new Error(fit.error);
      return fit.layout.arrangement.contentWidth;
    };
    expect(width(false)).toBeLessThan(width(true));
  });
});

interface Spec {
  pageSize: string;
  perPage: SheetCount;
  puzzles: number;
  count: number;
  largePrint?: boolean;
  hint?: ScrambleHint;
  answerLines?: boolean;
}

async function render({ pageSize, perPage, puzzles, count, largePrint = false, hint = 'none', answerLines = true }: Spec) {
  const doc = await createDocument({ title: 'T', author: 'A', creationDate: FIXED_DATE, fonts, record: true });
  return renderPrintable(doc, { kind: 'scramble', results: set(puzzles, count), perPage, hint, clues: CLUES, answerLines, pageSize, includeAnswerPage: true, largePrint, title: 'Animals' });
}

/** Whether the set fits, as the maker asks before making anything. */
function fits({ pageSize, perPage, puzzles, count, largePrint = false, hint = 'none' }: Spec): boolean {
  const { box } = printableLayout(pageSize, { page: 1, credit: creditDefault(pageSize), largePrint });
  return fitScramblePage(box, scramblePool(WORDS, hint, CLUES), { mode: 'puzzle', largePrint, title: 'Animals', perPage, total: puzzles, first: 0, count, answerLines: true }).ok;
}

const texts = (elements: readonly DrawnElement[]) => elements.flatMap((e) => (e.kind === 'text' ? [e] : []));
const apart = (a: Box, b: Box) => a.x + a.width <= b.x + 0.01 || b.x + b.width <= a.x + 0.01 || a.y + a.height <= b.y + 0.01 || b.y + b.height <= a.y + 0.01;

/** No two texts of a page overlap. */
function overlaps(elements: readonly DrawnElement[]): string[] {
  const all = texts(elements);
  return all.flatMap((a, i) => all.slice(i + 1).filter((b) => !apart(a.bbox, b.bbox)).map((b) => `${a.text} / ${b.text}`));
}

describe('large print with long words', () => {
  it('keeps every word of the puzzle and answer pages at 16 pt or more', async () => {
    const words = ['international space station', 'Wolfgang Amadeus Mozart', 'electroencephalography', 'Floccinaucinihilipilification'];
    const results = [generateScramble({ words, seed: 3 })];
    const doc = await createDocument({ title: 'T', author: 'A', creationDate: FIXED_DATE, fonts, record: true });
    const pages = renderPrintable(doc, { kind: 'scramble', results, perPage: 1, hint: 'letter', answerLines: true, pageSize: 'letter', includeAnswerPage: true, largePrint: true });
    expect(pages).toHaveLength(2);
    for (const { page } of pages) for (const t of texts(page.elements).filter((t) => t.role !== 'credit')) expect(t.size, t.text).toBeGreaterThanOrEqual(16);
  });
});

describe('word scramble pages', () => {
  it('fits, within the KDP rules, wherever the fit check says so, and throws where it says no', async () => {
    let fitted = 0;
    let refused = 0;
    for (const pageSize of ['letter', PAPERBACK_TRIMS.trims[0]!.id, '6x9']) {
      for (const perPage of SHEET_COUNTS) {
        for (const largePrint of [false, true]) {
          for (const hint of ['none', 'clue'] as const) {
            for (const count of [3, 14]) {
              const spec = { pageSize, perPage, puzzles: perPage + 1, count, largePrint, hint };
              if (!fits(spec)) {
                refused++;
                continue;
              }
              fitted++;
              for (const { page, content } of await render(spec)) {
                const where = JSON.stringify(spec);
                expect(elementProblems(page.elements, content, { largePrint }), where).toEqual([]);
                expect(overlaps(page.elements), where).toEqual([]);
              }
            }
          }
        }
      }
    }
    expect(fitted).toBeGreaterThan(30);
    expect(refused).toBeGreaterThan(5);
    await expect(render({ pageSize: '5x8', perPage: 6, puzzles: 6, count: 14, largePrint: true })).rejects.toThrow(/don’t fit/);
  });

  it('puts the puzzle pages first, then the answer pages, each answer on its word’s line', async () => {
    const pages = await render({ pageSize: 'letter', perPage: 2, puzzles: 3, count: 4 });
    expect(pages).toHaveLength(4);
    const results = set(3, 4);
    const words = (i: number) => texts(pages[i]!.page.elements).map((t) => t.text);
    expect(words(0)).toContain('Animals');
    expect(words(0)).toContain('Puzzle 1');
    expect(words(1)).toContain('Puzzle 3');
    for (const entry of results[0]!.entries) {
      expect(words(0)).toContain([...entry.scrambled].join(' '));
      expect(words(0)).not.toContain(entry.display.toUpperCase());
    }
    const answers = texts(pages[2]!.page.elements).filter((t) => t.role === 'answer');
    expect(answers.map((t) => t.text)).toEqual([...results[0]!.entries, ...results[1]!.entries].map((e) => e.display.toUpperCase()));
    expect(answers.every((t) => t.shade === SHADES.dark)).toBe(true);
    // The answer page mirrors the puzzle page: the same letters in the same places.
    const scrambles = (i: number) => texts(pages[i]!.page.elements).filter((t) => / /.test(t.text) && t.text.split(' ').every((c) => c.length === 1)).map((t) => [t.text, t.bbox]);
    expect(scrambles(2)).toEqual(scrambles(0));
  });

  it('numbers single-puzzle pages and prints hints and answer lines only when asked', async () => {
    const [first] = await render({ pageSize: 'letter', perPage: 1, puzzles: 2, count: 4, hint: 'letter', answerLines: false });
    const shown = texts(first!.page.elements).map((t) => t.text);
    expect(shown).toContain('Puzzle 1: Animals');
    expect(shown.filter((t) => t.startsWith('Starts with '))).toHaveLength(4);
    expect(first!.page.elements.filter((e) => e.kind === 'path')).toHaveLength(0);
    const [alone] = await render({ pageSize: 'letter', perPage: 1, puzzles: 1, count: 4 });
    expect(texts(alone!.page.elements)[0]!.text).toBe('Animals');
    expect(alone!.page.elements.filter((e) => e.kind === 'path')).toHaveLength(4);
  });

  it('saves the same bytes twice, with embedded fonts and pages of the size asked for', async () => {
    const make = () =>
      exportPrintable({ kind: 'scramble', results: set(3, 5), perPage: 1, hint: 'none', answerLines: true, pageSize: '6x9', includeAnswerPage: true, largePrint: true, title: 'Animals', creationDate: FIXED_DATE, fonts });
    const bytes = await make();
    expect(await make()).toEqual(bytes);
    const pdf = await inspectPdf(bytes);
    expect(pdfProblems(pdf, Array.from({ length: 6 }, () => ({ width: 432, height: 648 })))).toEqual([]);
    expect(printableFonts('scramble', { largePrint: true, includeAnswerPage: true, credit: false })).toEqual(['atkinson-bold', 'atkinson-regular']);
  });
});
