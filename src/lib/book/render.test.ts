import { createHash } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { getTrim, inToPt, validateInterior } from '@lib/kdp';
import { pageSizePt, type DrawnElement, type PdfPage } from '@lib/pdf';
import { fitAnswerThumbnail, mazeDrawing, mazeSpec, type Box, type MazeLayout, type SudokuLayout, type WordSearchLayout } from '@lib/pdf/fit';
import { loadWordLists } from '@lib/wordlists/catalog';
import type { PuzzleItem } from '@lib/workers';
import { runJobNow } from '@lib/workers/run-now';
import { elementProblems, inspectPdf, loadFontBytes, pdfProblems } from '@lib/pdf/__tests__/harness';
import { planJobs } from './jobs';
import { fitPuzzleSlot, fitSolutionSlot, layoutBook, solutionSlotOptions, type BookLayout, type BookPage, type BookSlot } from './layout';
import { bookFonts, createBookDocument, drawBook, renderBook, resultsByLabel, type BookResults } from './render';
import { defaultBookSpec, defaultSection, type BookSpec, type SectionSpec } from './spec';

/*
 * The book renderer against its layout: for books across the trims, numbering modes,
 * front matter settings, large print and notes pages, the PDF has the layout's pages, every
 * drawn element sits in its page's content box (so the gutter is on the inside), page
 * numbers appear exactly where the layout puts them, every label is on its puzzle and its
 * solution, each slot holds its own label's puzzle, and the KDP rules hold throughout.
 */

const wordLists = Object.fromEntries(loadWordLists().map((list) => [list.id, list]));
const context = { wordLists, year: 2026 };
const DATE = new Date('2026-10-29T00:00:00Z');
const fonts = loadFontBytes();
const EPS = 1e-6;

const ws = (id: string, patch: Partial<SectionSpec> = {}) => ({ ...defaultSection('wordsearch', id), count: 4, ...patch }) as SectionSpec;
const su = (id: string, patch: Partial<SectionSpec> = {}) => ({ ...defaultSection('sudoku', id), count: 5, ...patch }) as SectionSpec;
const mz = (id: string, patch: Partial<SectionSpec> = {}) => ({ ...defaultSection('maze', id), count: 3, ...patch }) as SectionSpec;
const book = (patch: Partial<BookSpec>): BookSpec => ({ ...defaultBookSpec(), title: 'Big Puzzle Book', subtitle: 'Word search, sudoku and mazes', author: 'A. Writer', ...patch });

const CASES: { name: string; spec: BookSpec }[] = [
  // Each is at least KDP's 24 pages.
  { name: 'one word search section, 8.5 × 11', spec: book({ sections: [ws('s1', { count: 17 })] }) },
  {
    name: 'three mixed sections, 6 × 9, multi-up pages',
    spec: book({
      trim: '6x9',
      sections: [
        ws('s1', { count: 14, perPage: 2, gridSize: 12, wordsPerPuzzle: 10, words: { source: 'themes', themes: ['animals', 'ocean'] } }),
        su('s2', { count: 8, perPage: 4, difficulty: { easy: 50, medium: 50 }, order: 'easiest-first' }),
        mz('s3', { count: 6, perPage: 2, audience: 'adults', difficulty: 'easy', size: { cols: 10, rows: 12 } }),
      ],
    }),
  },
  {
    name: '5 × 8, start-on-right off, per-section numbering, front matter numbered, centred numbers',
    spec: book({
      trim: '5x8',
      startOnRight: false,
      numbering: 'per-section',
      frontMatterNumbers: true,
      pageNumbers: { show: true, position: 'centre' },
      solutions: { include: true, perPage: 4 },
      sections: [su('s1', { count: 8, title: 'Sudoku' }), ws('s2', { count: 8, gridSize: 12, wordsPerPuzzle: 10, title: 'Word Search' })],
    }),
  },
  {
    name: 'large print 8.5 × 11 with notes blanks and the copyright credit',
    spec: book({
      largePrint: true,
      blankPageStyle: 'notes',
      copyrightCredit: true,
      solutions: { include: true, perPage: 4 },
      sections: [su('s1', { count: 9, perPage: 2 }), mz('s2', { count: 8 })],
    }),
  },
  {
    // Compact large-print answers (the default): thumbnail letters from 12 pt, so 4 fit a page.
    name: 'large print word search, 8.5 × 11, compact answers 4 a page',
    spec: book({ largePrint: true, solutions: { include: true, perPage: 4 }, sections: [ws('s1', { count: 20, gridSize: 12, wordsPerPuzzle: 10 })] }),
  },
  {
    // Full-size large-print answers keep 16 pt letters: 2 word search solutions a page.
    name: 'large print, 8.5 × 11, full-size answers 2 a page',
    spec: book({
      largePrint: true,
      largePrintAnswers: 'full',
      solutions: { include: true, perPage: 2 },
      sections: [ws('s1', { count: 8, gridSize: 10, wordsPerPuzzle: 8 }), su('s2', { count: 8, perPage: 2 })],
    }),
  },
  {
    name: '8 × 10, notes blanks, no page numbers',
    spec: book({
      trim: '8x10',
      blankPageStyle: 'notes',
      pageNumbers: { show: false, position: 'outside' },
      frontMatter: { title: true, copyright: true, belongsTo: false, howToPlay: true },
      sections: [mz('s1', { count: 6, perPage: 2 }), su('s2', { count: 13, difficulty: 'hard' })],
    }),
  },
];

/**
 * sha256 (first 16 hex) of each case's PDF, recorded from renderBook before T24 moved its
 * drawing into page display lists: the PDF must not change. Golden: never edit to pass.
 */
// These follow `site.name` (each book's Producer and Creator) and the credit line's host.
const BYTES_GOLDEN: Record<string, string> = {
  'one word search section, 8.5 × 11': '43be76158846e248',
  'three mixed sections, 6 × 9, multi-up pages': 'e4d7a74cd4021b44',
  '5 × 8, start-on-right off, per-section numbering, front matter numbered, centred numbers': 'caa986a65f1ddd25',
  'large print 8.5 × 11 with notes blanks and the copyright credit': '82971212445c4eca',
  'large print word search, 8.5 × 11, compact answers 4 a page': '9ffca39b87d9f9a6',
  'large print, 8.5 × 11, full-size answers 2 a page': '587027b4c0b98063',
  '8 × 10, notes blanks, no page numbers': '4c402f7e56662a2c',
};

/** The cases whose word search filler changed with blocklist version 2 (F-015): their version 1 bytes, unchanged. */
const BYTES_GOLDEN_BLOCKLIST_V1: Record<string, string> = {
  'one word search section, 8.5 × 11': '5e0e3c6d841daf49',
  'three mixed sections, 6 × 9, multi-up pages': '5163ca1df34f5fa8',
  '5 × 8, start-on-right off, per-section numbering, front matter numbered, centred numbers': '20f5a44a678bf991',
  'large print word search, 8.5 × 11, compact answers 4 a page': '4776b5d147d88d53',
};

/** The puzzles of a laid-out book, made in this thread as the worker would make them. */
async function puzzlesFor(layout: BookLayout, blocklistVersion?: number): Promise<BookResults> {
  const jobs = planJobs(layout, context);
  expect(jobs.issues).toEqual([]);
  const jobItems = jobs.items.map((item) => (item.kind === 'wordsearch' && blocklistVersion ? { ...item, options: { ...item.options, blocklistVersion } } : item));
  const items = (await runJobNow({ jobId: 'book', bookSeed: jobs.bookSeed, items: jobItems })) as PuzzleItem[];
  return resultsByLabel(items);
}

interface Rendered {
  layout: BookLayout;
  results: BookResults;
  pages: PdfPage[];
  bytes: Uint8Array;
}

async function render(spec: BookSpec, blocklistVersion?: number): Promise<Rendered> {
  const layout = layoutBook(spec, context);
  expect(layout.issues.filter((i) => i.severity === 'error')).toEqual([]);
  const results = await puzzlesFor(layout, blocklistVersion);
  const doc = await createBookDocument(layout, { fonts, creationDate: DATE, record: true });
  const pages = drawBook(doc, layout, results, { year: 2026 });
  return { layout, results, pages, bytes: await doc.save() };
}

const inside = (b: Box, box: Box) => b.x >= box.x - EPS && b.y >= box.y - EPS && b.x + b.width <= box.x + box.width + EPS && b.y + b.height <= box.y + box.height + EPS;
const centreIn = (b: Box, box: Box) => inside({ x: b.x + b.width / 2, y: b.y + b.height / 2, width: 0, height: 0 }, box);
const texts = (elements: readonly DrawnElement[]) => elements.filter((e): e is Extract<DrawnElement, { kind: 'text' }> => e.kind === 'text');
const inSlot = (elements: readonly DrawnElement[], slot: BookSlot) => elements.filter((e) => centreIn(e.bbox, slot.box));

/** A large-print solutions page with compact answers: its thumbnails' grids, where letters may be 12 pt. */
function compactAnswerGrids(layout: BookLayout, page: BookPage): Box[] {
  const { spec } = layout;
  if (!spec.largePrint || spec.largePrintAnswers !== 'compact' || page.kind !== 'solutions') return [];
  return page.slots.flatMap((slot) => {
    const fit = fitSolutionSlot(spec, slot);
    return fit.ok && 'grid' in fit.layout ? [(fit.layout as WordSearchLayout | SudokuLayout).grid] : [];
  });
}

/** Each section's results in book order, as the renderer places them. */
function placed(r: Rendered): Map<string, PuzzleItem> {
  const bySlot = new Map<string, PuzzleItem>();
  const { spec } = r.layout;
  spec.sections.forEach((section, s) => {
    const items = Array.from({ length: section.count }, (_, i) => r.results[`${section.id}-p${i + 1}`]!);
    if (section.type === 'sudoku' && section.order === 'easiest-first') {
      const rank = ['easy', 'medium', 'hard', 'expert'];
      items.sort((a, b) => {
        const ra = a.kind === 'sudoku' ? a.result.rating : null;
        const rb = b.kind === 'sudoku' ? b.result.rating : null;
        return rank.indexOf(ra!.difficulty) - rank.indexOf(rb!.difficulty) || ra!.score - rb!.score;
      });
    }
    items.forEach((item, i) => bySlot.set(`${s}:${i}`, item));
  });
  return bySlot;
}

it.each(Object.entries(BYTES_GOLDEN_BLOCKLIST_V1))('with blocklist version 1, %s: makes the bytes it made before version 2', async (name, golden) => {
  const { bytes } = await render(CASES.find((c) => c.name === name)!.spec, 1);
  expect(createHash('sha256').update(bytes).digest('hex').slice(0, 16)).toBe(golden);
}, 60_000);

describe.each(CASES)('renderBook: $name', ({ name, spec }) => {
  let r: Rendered;
  beforeAll(async () => {
    r = await render(spec);
  }, 60_000);

  it('has the layout’s pages, each exactly the trim', async () => {
    const pdf = await inspectPdf(r.bytes);
    const size = pageSizePt({ trim: getTrim(spec.trim), bleed: spec.bleed });
    expect(pdf.pageCount).toBe(r.layout.pageCount);
    expect(r.pages).toHaveLength(r.layout.pages.length);
    expect(pdfProblems(pdf, Array(r.layout.pageCount).fill(size))).toEqual([]);
    expect(pdf.title).toBe(spec.title);
    expect(pdf.author).toBe(spec.author);
  });

  it('keeps every element inside its page’s content box, with the gutter on the inside edge, and the KDP rules', () => {
    const width = r.pages[0]!.width;
    const gutter = inToPt(r.layout.margins.inside);
    for (const [i, page] of r.pages.entries()) {
      const p = r.layout.pages[i]!;
      const { content } = p;
      const insideEdge = p.side === 'right' ? content.x : width - content.x - content.width;
      expect(insideEdge, `page ${p.number}`).toBeCloseTo(gutter, 6);
      expect(elementProblems(page.elements, content, { largePrint: spec.largePrint, compactAnswers: compactAnswerGrids(r.layout, p) }), `page ${p.number} (${p.kind})`).toEqual([]);
      if (p.kind !== 'blank' || spec.blankPageStyle === 'notes') expect(page.elements.length, `page ${p.number}`).toBeGreaterThan(0);
      else expect(page.elements, `page ${p.number}`).toEqual([]);
    }
  });

  it('prints page numbers exactly on the pages that have one, with their own number, in the footer band', () => {
    for (const [i, page] of r.pages.entries()) {
      const p = r.layout.pages[i]!;
      const band = { x: p.content.x, y: p.content.y, width: p.content.width, height: p.body.y - p.content.y };
      const inBand = texts(page.elements).filter((t) => inside(t.bbox, band) && band.height > 0);
      expect(inBand.map((t) => t.text), `page ${p.number} (${p.kind})`).toEqual(p.pageNumber ? [String(p.number)] : []);
      // Nothing else reaches into the band.
      for (const e of page.elements) if (!inBand.includes(e as never)) expect(e.bbox.y, `page ${p.number}`).toBeGreaterThanOrEqual(p.body.y - EPS);
    }
    const shown = r.layout.pages.filter((p) => p.pageNumber).map((p) => p.kind);
    if (!spec.pageNumbers.show) expect(shown).toEqual([]);
    else if (spec.frontMatterNumbers) expect(new Set(r.layout.pages.filter((p) => !p.pageNumber).map((p) => p.kind))).toEqual(new Set(['title', 'blank'].filter((k) => r.layout.pages.some((p) => p.kind === k))));
    else {
      expect(new Set(shown)).toEqual(new Set(spec.solutions.include ? ['puzzles', 'solutions'] : ['puzzles']));
      expect(r.layout.pages.find((p) => p.pageNumber)!.kind).toBe('puzzles');
    }
  });

  it('labels every puzzle on its page and the same label on its solution', () => {
    const labels = { puzzles: [] as string[], solutions: [] as string[] };
    for (const [i, page] of r.pages.entries()) {
      const p = r.layout.pages[i]!;
      if (p.kind !== 'puzzles' && p.kind !== 'solutions') continue;
      for (const slot of p.slots) {
        const words = texts(inSlot(page.elements, slot)).map((t) => t.text);
        if (p.kind === 'puzzles') expect(words.some((w) => w === slot.label || w.startsWith(`${slot.label}:`) || w.startsWith(`${slot.label} ·`)), `${slot.label} on page ${p.number}`).toBe(true);
        else expect(words, `${slot.label} on page ${p.number}`).toContain(slot.label);
        labels[p.kind].push(slot.label);
      }
    }
    expect(labels.solutions).toEqual(spec.solutions.include ? labels.puzzles : []);
    expect(new Set(labels.puzzles).size).toBe(labels.puzzles.length);
    const first = r.layout.pages.find((p) => p.kind === 'solutions');
    if (first) expect(texts(r.pages[first.number - 1]!.elements).map((t) => t.text)).toContain('Solutions');
  });

  it('draws in each slot the puzzle of that label', () => {
    const bySlot = placed(r);
    for (const [i, page] of r.pages.entries()) {
      const p = r.layout.pages[i]!;
      if (p.kind !== 'puzzles' && p.kind !== 'solutions') continue;
      const answer = p.kind === 'solutions';
      for (const slot of p.slots) {
        const item = bySlot.get(`${slot.section}:${slot.index}`)!;
        const elements = inSlot(page.elements, slot);
        const glyphs = texts(elements).map((t) => t.text).filter((t) => t.length === 1);
        const where = `${slot.label} (${p.kind}, page ${p.number})`;
        if (item.kind === 'wordsearch') expect(glyphs.join(''), where).toBe(item.result.grid.flat().join(''));
        else if (item.kind === 'sudoku') {
          const digits = (answer ? item.result.solution : item.result.puzzle).filter((d) => d > 0).join('');
          expect(glyphs.join(''), where).toBe(digits);
        } else if (item.kind === 'maze') {
          const fit = answer
            ? fitAnswerThumbnail('maze', slot.box, mazeSpec(item.result), solutionSlotOptions(r.layout.spec, slot))
            : fitPuzzleSlot(r.layout.spec, slot, { exitSide: item.result.openings[1].side });
          const drawing = mazeDrawing((fit as { layout: MazeLayout }).layout, item.result, answer ? 'answer' : 'puzzle');
          const paths = elements.filter((e) => e.kind === 'path');
          expect(paths, where).toHaveLength((answer ? 1 : 0) + drawing.walls.length + 2 * drawing.markers.length);
          // Each wall segment sits in its recorded line's box: the same walls, in order.
          drawing.walls.forEach((w, k) => {
            const box = paths[(answer ? 1 : 0) + k]!.bbox;
            for (const pt of [w.from, w.to]) expect(inside({ ...pt, width: 0, height: 0 }, box), `${where} wall ${k}`).toBe(true);
          });
          if (answer) expect(paths[0]!.role).toBe('answer');
        }
      }
    }
  });

  it('centres each puzzle of a multi-up page in its slot; mazes in a row line up', () => {
    for (const [i, page] of r.pages.entries()) {
      const p = r.layout.pages[i]!;
      if (p.kind !== 'puzzles' || spec.sections[p.section!]!.perPage === 1) continue;
      const type = p.type!;
      const labelBaselines: number[] = [];
      for (const slot of p.slots) {
        const elements = inSlot(page.elements, slot);
        const where = `${slot.label} (page ${p.number})`;
        const top = Math.max(...elements.map((e) => e.bbox.y + e.bbox.height));
        const above = slot.box.y + slot.box.height - top;
        if (type === 'maze') {
          const label = texts(elements).find((t) => t.text.startsWith(slot.label))!;
          labelBaselines.push(label.bbox.y);
          expect(above, where).toBeGreaterThan(0);
        } else {
          // The label's top and the grid's frame (sudoku) or the word bank's last line (word search).
          const below = Math.min(...elements.map((e) => e.bbox.y)) - slot.box.y;
          expect(above, where).toBeCloseTo(below, 6);
        }
      }
      if (type === 'maze') {
        const rows = new Map<number, number[]>();
        p.slots.forEach((s, k) => rows.set(Math.round(s.box.y), [...(rows.get(Math.round(s.box.y)) ?? []), labelBaselines[k]!]));
        for (const row of rows.values()) expect(Math.max(...row) - Math.min(...row), `page ${p.number}`).toBeLessThan(1e-9);
      }
    }
  });

  it('embeds and subsets only the book’s fonts, and draws only with them', async () => {
    const pdf = await inspectPdf(r.bytes);
    const used = new Set(r.pages.flatMap((page) => texts(page.elements).map((t) => t.font)));
    expect([...used].sort()).toEqual(bookFonts(spec));
    expect(pdf.fonts).toHaveLength(bookFonts(spec).length);
    for (const font of pdf.fonts) expect(font.subset && font.fontFile !== null, font.baseFont).toBe(true);
  });

  it('passes validateInterior for the final page size and margins', () => {
    const { layout } = r;
    const result = validateInterior({ trim: getTrim(spec.trim), pageCount: layout.pageCount, paper: spec.paper, bleed: spec.bleed, pageSize: layout.pageSize, margins: layout.margins });
    expect(result.issues).toEqual([]);
    expect(pageSizePt({ trim: getTrim(spec.trim), bleed: spec.bleed })).toEqual({ width: inToPt(layout.pageSize.width), height: inToPt(layout.pageSize.height) });
  });

  it('makes the same bytes from the same layout, puzzles and date', { timeout: 30_000 }, async () => {
    const again = await renderBook(r.layout, r.results, { fonts, creationDate: DATE });
    const twice = await renderBook(r.layout, r.results, { fonts, creationDate: DATE });
    expect(again).toEqual(twice);
    expect(again.length).toBe(r.bytes.length);
  });

  it('makes the bytes it made before the page display lists (T24)', async () => {
    const bytes = await renderBook(r.layout, r.results, { fonts, creationDate: DATE });
    expect(createHash('sha256').update(bytes).digest('hex').slice(0, 16)).toBe(BYTES_GOLDEN[name]);
  });
});

describe('renderBook refuses what it can’t make', () => {
  it('a layout with errors', async () => {
    const layout = layoutBook(book({ trim: '5x8', largePrint: true, sections: [ws('s1', { gridSize: 25, wordsPerPuzzle: 25 })] }), context);
    expect(layout.issues.some((i) => i.severity === 'error')).toBe(true);
    await expect(renderBook(layout, {}, { fonts, creationDate: DATE })).rejects.toThrow(/can’t be made yet/);
  });

  it('a missing puzzle, or one of the wrong kind', async () => {
    const layout = layoutBook(book({ sections: [mz('s1', { count: 20 })] }), context);
    const mazes = await puzzlesFor(layout);
    const { 's1-p20': _, ...missing } = mazes;
    await expect(renderBook(layout, missing, { fonts, creationDate: DATE })).rejects.toThrow('The puzzle “s1-p20” is missing');
    const sudoku = layoutBook(book({ sections: [su('s1', { count: 20 })] }), context);
    await expect(renderBook(sudoku, mazes, { fonts, creationDate: DATE })).rejects.toThrow('The puzzle “s1-p1” is a maze, not a sudoku.');
  });
});
