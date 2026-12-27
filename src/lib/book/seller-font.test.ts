import { beforeAll, describe, expect, it } from 'vitest';
import { elementProblems, inspectPdf, loadFontBytes } from '@lib/pdf/__tests__/harness';
import { atkinson, otf } from '@lib/pdf/__tests__/seller-fonts';
import type { DisplayOp } from '@lib/pdf/display-list';
import { fontMetrics, PDF_CHARSET } from '@lib/pdf/fonts';
import { readSellerFont } from '@lib/pdf/read-font';
import { registerSellerFont, type SellerFontData } from '@lib/pdf/seller-font';
import { loadWordLists } from '@lib/wordlists/catalog';
import type { PuzzleItem } from '@lib/workers/protocol';
import { runJobNow } from '@lib/workers/run-now';
import { planJobs } from './jobs';
import { layoutBook, type BookLayout } from './layout';
import { bookLimits } from './limits';
import { bookPageList } from './page-drawing';
import { createBookDocument, drawBook, renderBook, resultsByLabel, type BookResults } from './render';
import { defaultBookSpec, defaultSection, parseSpec, serializeSpec, validateBookSpec, type BookSpec, type SectionSpec } from './spec';

const wordLists = Object.fromEntries(loadWordLists().map((list) => [list.id, list]));
const context = { wordLists, year: 2026 };
const section = (type: 'wordsearch' | 'sudoku' | 'maze', id: string, patch: Partial<SectionSpec> = {}) => ({ ...defaultSection(type, id), count: 4, ...patch }) as SectionSpec;
const book = (patch: Partial<BookSpec> = {}): BookSpec => ({
  ...defaultBookSpec(),
  title: 'The Very Big Weekend Puzzle Collection',
  subtitle: 'Word searches, sudoku and mazes for quiet afternoons',
  author: 'A. Maker',
  blankPageStyle: 'notes',
  dividerPages: true,
  pageStyle: 'corners',
  solutions: { include: true, perPage: 2 },
  sections: [section('wordsearch', 's1', { gridSize: 10, wordsPerPuzzle: 8 }), section('sudoku', 's2', { perPage: 2 }), section('maze', 's3', { size: { cols: 8, rows: 8 } })],
  ...patch,
});

const fonts: [string, Uint8Array][] = [
  ['TrueType', atkinson()],
  ['CFF', otf()],
];
const faces = new Map<string, SellerFontData>();
beforeAll(async () => {
  for (const [name, bytes] of fonts) faces.set(name, await readSellerFont(bytes, 'Mine.ttf'));
}, 60_000);

const lay = (spec: BookSpec, face?: SellerFontData) => layoutBook(spec, { ...context, ...(face && { face: face.id }) });
const ops = (layout: BookLayout) => layout.pages.map((p) => bookPageList(layout, p, { year: 2026, puzzle: () => undefined }).list.ops);
const texts = (list: readonly DisplayOp[]) => list.flatMap((o) => (o.op === 'text' ? [o] : []));
/** Each text's ink (y up), and each shape drawn inside the content box (the heading marks). */
function drawnBoxes(list: readonly DisplayOp[]): { top: number; bottom: number; mark: boolean; text: string }[] {
  return list.flatMap((o): { top: number; bottom: number; mark: boolean; text: string }[] => {
    if (o.op === 'text') {
      const m = fontMetrics(o.options.font);
      const ink = m.ink?.(o.text) ?? { top: m.capHeight, bottom: m.descent };
      return [{ top: o.options.y + ink.top * o.options.size, bottom: o.options.y + ink.bottom * o.options.size, mark: false, text: o.text }];
    }
    const ys = o.commands.flatMap((c) => (c.op === 'Z' ? [] : [c.y]));
    const height = Math.max(...ys) - Math.min(...ys);
    // The border is as tall as the page; a mark is a few points.
    return height > 40 ? [] : [{ top: Math.max(...ys) + 0.4, bottom: Math.min(...ys) - 0.4, mark: true, text: '' }];
  });
}
const make = async (layout: BookLayout): Promise<BookResults> => {
  const jobs = planJobs(layout, context);
  return resultsByLabel((await runJobNow({ jobId: 'book', bookSeed: jobs.bookSeed, items: jobs.items })) as PuzzleItem[]);
};

describe('a seller font in the book (R14)', () => {
  it('is an optional spec field that round-trips, and is absent otherwise', () => {
    expect('titleFont' in validateBookSpec(book()).spec).toBe(false);
    const spec = book({ titleFont: 'Mine.ttf' });
    const parsed = parseSpec(serializeSpec(spec));
    expect(parsed).toEqual({ ok: true, spec: validateBookSpec(spec).spec });
    expect(validateBookSpec({ ...spec, titleFont: 7 }).issues).toHaveLength(1);
  });

  it('blocks export while the named file hasn’t been chosen, and says so', () => {
    for (const layout of [lay(book({ titleFont: 'Mine.ttf' })), lay(book({ titleFont: 'Other.ttf' }), faces.get('CFF'))]) {
      expect(layout.face).toBeUndefined();
      expect(layout.issues.filter((i) => i.severity === 'error')).toMatchObject([{ code: 'font-missing', path: 'titleFont' }]);
    }
  });

  it.each(['corners', 'rounded', 'double', 'line'] as const)('%s: the mark under a title stays clear of the text below, with deep or no descenders', async (pageStyle) => {
    // Display fonts have very deep descenders, or (all capitals) none at all.
    const read = faces.get('TrueType')!;
    for (const [n, deepness] of [3, 0].entries()) for (const subtitle of ['Subtitle here', '']) {
      const glyphs = Object.fromEntries(Object.entries(read.glyphs).map(([ch, g]) => [ch, g.box[1] < 0 ? { ...g, box: [g.box[0], g.box[1] * deepness, g.box[2], g.box[3]] as const } : g]));
      const deep: SellerFontData = { ...read, id: `seller-deep${n}`, glyphs };
      registerSellerFont(deep);
      const layout = lay(book({ title: 'Big puzzling joy', subtitle, pageStyle, titleFont: 'Mine.ttf' }), deep);
      for (const page of layout.pages.filter((p) => p.kind === 'title' || p.kind === 'divider')) {
        const list = bookPageList(layout, page, { year: 2026, puzzle: () => undefined }).list.ops;
        const drawn = drawnBoxes(list);
        const marks = drawn.filter((d) => d.mark);
        expect(marks.length).toBeGreaterThan(0);
        for (const mark of marks) {
          for (const text of drawn.filter((d) => !d.mark)) {
            expect(mark.bottom < text.top && text.bottom < mark.top, `${page.kind}: mark over “${text.text}”`).toBe(false);
          }
        }
      }
    }
  });

  it('a font that the spec doesn’t name changes nothing', () => {
    const plain = lay(book());
    expect(lay(book(), faces.get('CFF'))).toEqual(plain);
  });

  it.each(['TrueType', 'CFF'])('%s: changes no page, box, slot, issue, limit or puzzle', (kind) => {
    for (const patch of [{}, { largePrint: true, trim: '8.5x11' }, { trim: '5x8', bleed: true }]) {
      const plain = lay(book(patch));
      const styled = lay(book({ ...patch, titleFont: 'Mine.ttf' }), faces.get(kind));
      expect(styled.face).toBe(faces.get(kind)!.id);
      expect(styled.pages).toEqual(plain.pages);
      expect(styled.pageCount).toBe(plain.pageCount);
      expect(styled.issues.filter((i) => i.code !== 'font-not-used')).toEqual(plain.issues);
      expect(bookLimits(styled, context)).toEqual(bookLimits(plain, context));
      expect(planJobs(styled, context)).toEqual(planJobs(plain, context));
    }
  });

  it.each([false, true])('large print %s: the font sets titles and headings only', (largePrint) => {
    const face = faces.get('CFF')!;
    const layout = lay(book({ largePrint, trim: '8.5x11', titleFont: 'Mine.ttf' }), face);
    const pages = ops(layout);
    const own = (kind: string) => texts(pages[layout.pages.findIndex((p) => p.kind === kind)]!).filter((t) => t.options.font === face.id);
    expect(own('title').map((t) => t.text).join(' ')).toContain('Weekend');
    expect(own('divider').length).toBeGreaterThan(0);
    expect(own('how-to-play').length > 1).toBe(!largePrint);
    expect(own('how-to-play')[0]!.text).toContain('How');
    expect(own('copyright').length > 0).toBe(!largePrint);
    expect(own('solutions').map((t) => t.text)).toEqual(['Solutions']);
    layout.pages.forEach((p, i) => {
      for (const t of texts(pages[i]!)) {
        if (t.options.font !== face.id) continue;
        expect(t.options.size).toBeGreaterThanOrEqual(largePrint ? 16 : 7);
        // Page numbers keep the book's font.
        expect(t.text).not.toBe(String(p.number));
      }
    });
  });

  it('keeps text it can’t set in the book’s font, and names it', async () => {
    const face = await readSellerFont(otf([...PDF_CHARSET].filter((c) => c !== 'é').join('')), 'Mine.ttf');
    const layout = lay(book({ title: 'Café Puzzles', titleFont: 'Mine.ttf' }), face);
    const title = texts(ops(layout)[0]!);
    expect(title.find((t) => t.text === 'Café Puzzles')!.options.font).toBe('geist-semibold');
    expect(title.find((t) => t.text === 'A. Maker')!.options.font).toBe(face.id);
    expect(layout.issues.find((i) => i.code === 'font-not-used')!.message).toContain('“é”');
    expect(layout.issues.every((i) => i.severity !== 'error')).toBe(true);
  });

  it.each(['TrueType', 'CFF'])('%s: the PDF embeds it, stays inside the margins and keeps the puzzles', async (kind) => {
    const face = faces.get(kind)!;
    const bytes = fonts.find(([name]) => name === kind)![1];
    const spec = book({ title: 'Weekend '.repeat(8).trim(), titleFont: 'Mine.ttf' });
    const [plain, styled] = [lay({ ...spec, titleFont: undefined }), lay(spec, face)];
    const results = await make(plain);
    const all = { ...(loadFontBytes()), [face.id]: bytes };
    const draw = async (layout: BookLayout) => drawBook(await createBookDocument(layout, { fonts: all, creationDate: new Date(0), record: true }), layout, results, { year: 2026 });
    const [before, after] = [await draw(plain), await draw(styled)];
    after.forEach((page, i) => {
      const own = page.elements.filter((e) => e.kind === 'text' && e.font === face.id);
      expect(elementProblems(own, styled.pages[i]!.content), `page ${i + 1}`).toEqual([]);
      for (const a of own) {
        for (const b of page.elements) {
          if (a === b || b.kind !== 'text') continue;
          const hit = a.bbox.x < b.bbox.x + b.bbox.width - 0.01 && b.bbox.x < a.bbox.x + a.bbox.width - 0.01 && a.bbox.y < b.bbox.y + b.bbox.height - 0.01 && b.bbox.y < a.bbox.y + a.bbox.height - 0.01;
          expect(hit, `page ${i + 1}: ${a.kind === 'text' && a.text} over ${b.text}`).toBe(false);
        }
      }
      // Everything that isn't a title or heading is as it was.
      if (styled.pages[i]!.kind === 'puzzles') {
        const puzzle = (elements: typeof page.elements) => elements.filter((e) => !(e.kind === 'text' && (e.font === face.id || /^(Puzzle|Sudoku|Maze) \d/.test(e.text))));
        expect(puzzle(page.elements)).toEqual(puzzle(before[i]!.elements));
      }
    });
    const pdf = await renderBook(styled, results, { fonts: all, creationDate: new Date(0) });
    // The built-in fonts stay subsets; the seller's is embedded whole.
    const embedded = (await inspectPdf(pdf)).fonts;
    expect(embedded.every((f) => f.fontFile)).toBe(true);
    expect(embedded.filter((f) => !f.subset)).toHaveLength(1);
    // Without the font the file is byte-identical, whatever was read before.
    const options = { fonts: loadFontBytes(), creationDate: new Date(0) };
    expect(await renderBook(plain, results, options)).toEqual(await renderBook(lay({ ...spec, titleFont: undefined }, face), results, { ...options, fonts: all }));
  }, 120_000);
});
