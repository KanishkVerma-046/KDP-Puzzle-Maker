import { beforeAll, describe, expect, it } from 'vitest';
import { fontMetrics } from '@lib/pdf';
import { svgPage, type SvgPage } from '@lib/pdf/svg-writer';
import { loadFontBytes } from '@lib/pdf/__tests__/harness';
import { loadWordLists } from '@lib/wordlists/catalog';
import type { PuzzleItem } from '@lib/workers';
import { runJobNow } from '@lib/workers/run-now';
import { bookOrder, planJobs } from './jobs';
import { layoutBook, type BookLayout } from './layout';
import { bookPageList, bookPageSize } from './page-drawing';
import { createBookDocument, drawBook, resultsByLabel } from './render';
import { defaultBookSpec, defaultSection, type BookSpec, type SectionSpec } from './spec';
import type { DrawnElement, PdfPage } from '@lib/pdf';

/*
 * One drawing, two outputs (T24): for each page of several books, the display list written
 * as SVG has the PDF page's size and, call for call in the PDF's order, the same texts
 * (font, size, shade, role, baseline) and the same paths (stroke, fill, bounds).
 */

const wordLists = Object.fromEntries(loadWordLists().map((list) => [list.id, list]));
const context = { wordLists, year: 2026 };
const DATE = new Date('2026-10-29T00:00:00Z');
const fonts = loadFontBytes();

const ws = (id: string, patch: Partial<SectionSpec> = {}) => ({ ...defaultSection('wordsearch', id), count: 4, ...patch }) as SectionSpec;
const su = (id: string, patch: Partial<SectionSpec> = {}) => ({ ...defaultSection('sudoku', id), count: 5, ...patch }) as SectionSpec;
const mz = (id: string, patch: Partial<SectionSpec> = {}) => ({ ...defaultSection('maze', id), count: 3, ...patch }) as SectionSpec;
const book = (patch: Partial<BookSpec>): BookSpec => ({ ...defaultBookSpec(), title: 'Big Puzzle Book', subtitle: 'Word search, sudoku and mazes', author: 'A. Writer', ...patch });

const CASES: { name: string; spec: BookSpec }[] = [
  {
    name: 'three mixed sections, 6 × 9, multi-up, start-on-right blanks, solutions',
    spec: book({
      trim: '6x9',
      sections: [
        ws('s1', { count: 12, perPage: 2, gridSize: 12, wordsPerPuzzle: 10 }),
        su('s2', { count: 8, perPage: 4, difficulty: { easy: 50, medium: 50 }, order: 'easiest-first' }),
        mz('s3', { count: 9, perPage: 2, audience: 'adults', difficulty: 'easy', size: { cols: 10, rows: 12 } }),
      ],
    }),
  },
  {
    name: 'large print, notes blanks, the credit, 8.5 × 11',
    spec: book({ largePrint: true, blankPageStyle: 'notes', copyrightCredit: true, solutions: { include: true, perPage: 4 }, sections: [su('s1', { count: 11, perPage: 2 }), mz('s2', { count: 9 })] }),
  },
  {
    name: 'large print word search, compact answers, 8.5 × 11',
    spec: book({ largePrint: true, solutions: { include: true, perPage: 4 }, sections: [ws('s1', { count: 19, gridSize: 12, wordsPerPuzzle: 10 })] }),
  },
  {
    name: 'small sudoku and per-section numbers, 5 × 8, centred numbers',
    spec: book({
      trim: '5x8',
      numbering: 'per-section',
      frontMatterNumbers: true,
      pageNumbers: { show: true, position: 'centre' },
      sections: [su('s1', { count: 11, size: 6, difficulty: 'easy' } as Partial<SectionSpec>), su('s2', { count: 17, size: 4, perPage: 4, difficulty: 'easy' } as Partial<SectionSpec>)],
    }),
  },
  {
    name: 'no page numbers, no solutions, 8 × 10',
    spec: book({ trim: '8x10', pageNumbers: { show: false, position: 'outside' }, solutions: { include: false, perPage: 6 }, sections: [mz('s1', { count: 17, perPage: 2 }), ws('s2', { count: 11 })] }),
  },
];

interface Made {
  layout: BookLayout;
  pdf: PdfPage[];
  svg: SvgPage[];
}

async function make(spec: BookSpec): Promise<Made> {
  const layout = layoutBook(spec, context);
  expect(layout.issues.filter((i) => i.severity === 'error')).toEqual([]);
  const jobs = planJobs(layout, context);
  const items = (await runJobNow({ jobId: 'book', bookSeed: jobs.bookSeed, items: jobs.items })) as PuzzleItem[];
  const results = resultsByLabel(items);
  const doc = await createBookDocument(layout, { fonts, creationDate: DATE, record: true });
  const pdf = drawBook(doc, layout, results, { year: 2026 });
  const order = bookOrder(jobs, items);
  const svg = layout.pages.map((p) => {
    const { list, missing } = bookPageList(layout, p, { year: 2026, puzzle: (slot) => items[order[slot.section]![slot.index]!] });
    expect(missing).toEqual([]);
    return svgPage(list);
  });
  return { layout, pdf, svg };
}

const texts = (elements: readonly DrawnElement[]) => elements.filter((e) => e.kind === 'text');
const paths = (elements: readonly DrawnElement[]) => elements.filter((e) => e.kind === 'path');

/** The box of an SVG path's points, back in PDF points (y up). */
function pointsBox(d: string, height: number) {
  const numbers = [...d.matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
  const xs = numbers.filter((_, i) => i % 2 === 0);
  const ys = numbers.filter((_, i) => i % 2 === 1).map((y) => height - y);
  return { left: Math.min(...xs), right: Math.max(...xs), bottom: Math.min(...ys), top: Math.max(...ys) };
}

describe.each(CASES)('book pages as SVG: $name', ({ spec }) => {
  let m: Made;
  beforeAll(async () => {
    m = await make(spec);
  });

  it('has one SVG page per PDF page, each the PDF page’s size', () => {
    expect(m.svg).toHaveLength(m.pdf.length);
    const size = bookPageSize(m.layout.spec);
    for (const [i, page] of m.svg.entries()) {
      expect({ width: page.width, height: page.height }).toEqual({ width: m.pdf[i]!.width, height: m.pdf[i]!.height });
      expect({ width: page.width, height: page.height }).toEqual(size);
    }
  });

  it('draws the PDF’s texts in its order: words, fonts, sizes, shades, roles, baselines', () => {
    for (const [i, page] of m.svg.entries()) {
      const pdfTexts = texts(m.pdf[i]!.elements);
      const svgTexts = page.shapes.filter((s) => s.kind === 'text');
      expect(svgTexts.map((t) => t.text), `page ${i + 1}`).toEqual(pdfTexts.map((e) => e.kind === 'text' && e.text));
      svgTexts.forEach((t, k) => {
        const e = pdfTexts[k]!;
        if (e.kind !== 'text') return;
        expect([t.font, t.size, t.shade, t.role ?? null]).toEqual([e.font, e.size, e.shade, e.role ?? null]);
        expect(t.x, t.text).toBeCloseTo(e.bbox.x, 2);
        expect(t.y, t.text).toBeCloseTo(page.height - (e.bbox.y - fontMetrics(e.font).descent * e.size), 2);
      });
    }
  });

  it('draws the PDF’s paths in its order: strokes, fills, roles and bounds', () => {
    for (const [i, page] of m.svg.entries()) {
      const pdfPaths = paths(m.pdf[i]!.elements);
      const svgPaths = page.shapes.filter((s) => s.kind === 'path');
      expect(svgPaths.length, `page ${i + 1}`).toBe(pdfPaths.length);
      svgPaths.forEach((s, k) => {
        const e = pdfPaths[k]!;
        if (e.kind !== 'path') return;
        expect(s.stroke ? { width: s.stroke.width, shade: s.stroke.shade } : undefined).toEqual(e.stroke);
        expect(s.fill ?? undefined).toEqual(e.fill);
        expect(s.role ?? null).toBe(e.role ?? null);
        // Butt and round ends, no curves: the PDF's box is the points' box padded by half the stroke.
        if (s.stroke?.cap === 'square' || s.d.includes('C')) return;
        const box = pointsBox(s.d, page.height);
        const pad = s.stroke ? s.stroke.width / 2 : 0;
        expect(box.left - pad).toBeCloseTo(e.bbox.x, 2);
        expect(box.bottom - pad).toBeCloseTo(e.bbox.y, 2);
        expect(box.right + pad).toBeCloseTo(e.bbox.x + e.bbox.width, 2);
        expect(box.top + pad).toBeCloseTo(e.bbox.y + e.bbox.height, 2);
      });
    }
  });

  it('covers every kind of page the book has', () => {
    const kinds = new Set(m.layout.pages.map((p) => p.kind));
    expect(kinds.has('title') && kinds.has('puzzles')).toBe(true);
    if (spec.solutions.include) expect(kinds.has('solutions')).toBe(true);
  });
});

describe('the display list and the start-on-right blanks', () => {
  it('draws nothing on a plain blank page, and the notes lines on a notes blank', async () => {
    const plain = await make(CASES[0]!.spec);
    const blanks = plain.layout.pages.filter((p) => p.kind === 'blank');
    expect(blanks.length).toBeGreaterThan(0);
    for (const p of blanks) expect(plain.svg[p.number - 1]!.shapes).toEqual([]);
    const notes = await make(CASES[1]!.spec);
    const notesBlanks = notes.layout.pages.filter((p) => p.kind === 'blank');
    expect(notesBlanks.length).toBeGreaterThan(0);
    for (const p of notesBlanks) expect(notes.svg[p.number - 1]!.shapes.some((s) => s.kind === 'text' && s.text === 'Notes')).toBe(true);
  });

  it('leaves a slot empty, and says so, while its puzzle isn’t made', () => {
    const layout = layoutBook(CASES[0]!.spec, context);
    const page = layout.pages.find((p) => p.kind === 'puzzles' && p.slots.length === 2)!;
    const { list, missing } = bookPageList(layout, page, { year: 2026, puzzle: () => undefined });
    expect(missing).toEqual(page.slots);
    // Only the page number is drawn.
    expect(list.ops.map((o) => o.op)).toEqual(page.pageNumber ? ['text'] : []);
  });
});
