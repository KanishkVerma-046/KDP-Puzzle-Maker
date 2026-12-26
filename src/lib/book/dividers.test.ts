import { describe, expect, it } from 'vitest';
import { getTrim } from '@lib/kdp';
import { elementProblems, inspectPdf, loadFontBytes, pdfProblems } from '@lib/pdf/__tests__/harness';
import type { DrawnElement } from '@lib/pdf';
import { loadWordLists } from '@lib/wordlists/catalog';
import type { PuzzleItem } from '@lib/workers/protocol';
import { runJobNow } from '@lib/workers/run-now';
import { applyImport, planImport } from './import';
import { planJobs } from './jobs';
import { layoutBook, type BookLayout } from './layout';
import { bookPageSize } from './page-drawing';
import { planBook } from './plan';
import { createBookDocument, drawBook, resultsByLabel } from './render';
import { BOOK_LIMITS, defaultBookSpec, defaultSection, parseSpec, serializeSpec, validateBookSpec, type BookSpec, type SectionSpec } from './spec';

const wordLists = Object.fromEntries(loadWordLists().map((list) => [list.id, list]));
const context = { wordLists, year: 2026 };

const section = (type: 'wordsearch' | 'sudoku' | 'maze', id: string, patch: Partial<SectionSpec> = {}) => ({ ...defaultSection(type, id), count: 8, ...patch }) as SectionSpec;
const book = (patch: Partial<BookSpec> = {}): BookSpec => ({
  ...defaultBookSpec(),
  sections: [section('wordsearch', 's1'), section('sudoku', 's2', { dividerLine: 'Take your time.' }), section('maze', 's3')],
  ...patch,
});
const on = (patch: Partial<BookSpec> = {}) => book({ dividerPages: true, ...patch });
const kinds = (layout: BookLayout) => layout.pages.map((p) => p.kind);
const dividers = (layout: BookLayout) => layout.pages.filter((p) => p.kind === 'divider');

describe('spec', () => {
  it('leaves the fields out unless used, so old settings files are byte-identical', () => {
    const old = serializeSpec(defaultBookSpec());
    expect(old).not.toMatch(/divider/i);
    expect(serializeSpec({ ...defaultBookSpec(), dividerPages: false as never, sections: [{ ...defaultSection('wordsearch'), dividerLine: '' }] })).toBe(old);
    expect(parseSpec(old)).toMatchObject({ ok: true });
  });

  it('keeps the switch and the lines through a settings file', () => {
    const parsed = parseSpec(serializeSpec(on()));
    expect(parsed.ok && parsed.spec.dividerPages).toBe(true);
    expect(parsed.ok && parsed.spec.sections[1]!.dividerLine).toBe('Take your time.');
    expect(parsed.ok && parsed.spec.specVersion).toBe(1);
  });

  it('refuses a bad value by name', () => {
    const { issues } = validateBookSpec({ ...defaultBookSpec(), dividerPages: 'yes', sections: [{ type: 'maze', dividerLine: 'x'.repeat(BOOK_LIMITS.dividerLine + 1) }] });
    expect(issues.map((i) => i.path)).toEqual(['dividerPages', 'sections[0].dividerLine']);
  });

  it('gives imported theme sections no copy of another section’s line', () => {
    const spec = book({ sections: [section('wordsearch', 's1', { dividerLine: 'Mine' })] });
    const plan = planImport(spec, 'theme,word\nZoo,lion\nZoo,tiger\nZoo,zebra\nZoo,camel\nZoo,otter\nZoo,panda', { layout: 'themes', puzzles: 4, mode: 'replace', target: 's1' });
    if (!plan.ok) throw new Error(plan.message);
    const next = applyImport(spec, plan);
    expect(next.sections).toHaveLength(2);
    expect(next.sections[1]!.dividerLine).toBeUndefined();
  });
});

describe('plan', () => {
  const input = {
    sections: [
      { type: 'wordsearch' as const, count: 8, perPage: 1 as const, solutionsPerPage: 4 },
      { type: 'sudoku' as const, count: 9, perPage: 1 as const, solutionsPerPage: 4 },
    ],
    frontMatter: { title: true, copyright: true, belongsTo: false, howToPlay: false },
    startOnRight: true,
    trim: getTrim('8.5x11'),
    paper: 'black-white' as const,
  };

  it('puts each section title page on a right-hand page, its puzzles straight after it', () => {
    const plan = planBook({ ...input, dividers: true });
    const at = plan.blocks.findIndex((b) => b.kind === 'divider');
    expect(plan.blocks[at]).toMatchObject({ kind: 'divider', section: 0, type: 'wordsearch', firstPage: 3, pages: 1 });
    expect(plan.blocks[at + 1]).toMatchObject({ kind: 'puzzles', section: 0, firstPage: 4 });
    for (const b of plan.blocks) if (b.kind === 'divider') expect(b.firstPage % 2).toBe(1);
  });

  it('follows the page before when sections need not start on the right', () => {
    const plan = planBook({ ...input, startOnRight: false, dividers: true });
    expect(plan.blocks.filter((b) => b.kind === 'blank' && b.reason === 'start-on-right')).toHaveLength(0);
    expect(plan.blocks.filter((b) => b.kind === 'divider').map((b) => b.firstPage)).toEqual([3, 12]);
  });

  it('never puts two blank pages together', () => {
    const plan = planBook({ ...input, dividers: true });
    const blank = plan.blocks.map((b) => b.kind === 'blank');
    expect(blank.some((b, i) => b && blank[i + 1])).toBe(false);
  });

  it('is unchanged without the option', () => {
    expect(planBook({ ...input, dividers: false })).toEqual(planBook(input));
  });
});

describe('layout', () => {
  it('has one title page before each section, with no page number', () => {
    const layout = layoutBook(on(), context);
    expect(layout.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(dividers(layout).map((p) => [p.section, p.type])).toEqual([[0, 'wordsearch'], [1, 'sudoku'], [2, 'maze']]);
    for (const page of dividers(layout)) {
      expect(page.pageNumber).toBeNull();
      expect(page.side).toBe('right');
      expect(layout.pages[page.number]).toMatchObject({ kind: 'puzzles', section: page.section });
    }
    for (const page of layout.pages) if (page.pageNumber) expect(page.pageNumber.text).toBe(String(page.number));
  });

  it('keeps every puzzle, its number and its seed; only pages move', () => {
    const off = layoutBook(book(), context);
    const layout = layoutBook(on(), context);
    expect(planJobs(layout, { wordLists }).items).toEqual(planJobs(off, { wordLists }).items);
    const slots = (l: BookLayout) => l.pages.filter((p) => p.kind === 'puzzles').flatMap((p) => p.slots.map((s) => s.label));
    expect(slots(layout)).toEqual(slots(off));
    expect(kinds(off)).not.toContain('divider');
    expect(layout.pageCount).toBeGreaterThan(off.pageCount);
  });

  it('works out KDP’s page limits and gutter from the count with the title pages', () => {
    // 140 puzzle pages, a title and copyright page and 7 solution pages: at the 150-page gutter band's edge.
    const spec = (dividerPages: boolean) =>
      book({
        ...(dividerPages && { dividerPages }),
        startOnRight: false,
        frontMatter: { title: true, copyright: true, belongsTo: false, howToPlay: false },
        solutions: { include: true, perPage: 9 },
        sections: [section('sudoku', 's1', { count: 70 }), section('sudoku', 's2', { count: 63 })],
      });
    const off = layoutBook(spec(false), context);
    const layout = layoutBook(spec(true), context);
    expect(off.pageCount).toBeLessThanOrEqual(150);
    expect(layout.pageCount).toBeGreaterThan(150);
    expect(layout.margins.inside).toBeGreaterThan(off.margins.inside);
  });

  it('reports text the fonts can’t print, only while the option is on', () => {
    const sections = [section('maze', 's1', { title: 'Mazes 迷', dividerLine: 'Go 🚀' })];
    expect(layoutBook(book({ sections }), context).issues.filter((i) => i.code === 'unsupported-character')).toEqual([]);
    const issues = layoutBook(on({ sections }), context).issues.filter((i) => i.code === 'unsupported-character');
    expect(issues.map((i) => i.path)).toEqual(['sections[0].title', 'sections[0].dividerLine']);
  });

  it('reports a section name too long for its title page', () => {
    const layout = layoutBook(on({ trim: '5x8', largePrint: true, sections: [section('maze', 's1', { title: 'W'.repeat(60) })] }), context);
    expect(layout.issues).toContainEqual(expect.objectContaining({ code: 'front-matter-doesnt-fit', severity: 'error', section: 0, path: 'sections[0].title' }));
  });
});

describe('issues the title pages cause', () => {
  const codes = (l: BookLayout, code: string) => l.issues.filter((i) => i.code === code);
  const words = (id: string, count: number, patch: Partial<SectionSpec> = {}) => section('wordsearch', id, { count, ...patch });

  it('says they widened the gutter, for solutions too', () => {
    const spec = book({ largePrint: true, solutions: { include: true, perPage: 4 }, sections: [words('s1', 116, { gridSize: 13 })] } as Partial<BookSpec>);
    expect(codes(layoutBook(spec, context), 'solutions-dont-fit')).toEqual([]);
    const [issue] = codes(layoutBook({ ...spec, dividerPages: true }, context), 'solutions-dont-fit');
    expect(issue!.message).toMatch(/widens the gutter\. Choose a smaller setting or turn section title pages off\.$/);
  });

  it('says they count towards KDP’s maximum', () => {
    const spec = book({ startOnRight: false, frontMatter: { title: false, copyright: false, belongsTo: false, howToPlay: false }, solutions: { include: false, perPage: 4 }, paper: 'premium-color', sections: [] } as Partial<BookSpec>);
    const max = planBook({ sections: [{ type: 'sudoku', count: 1, perPage: 1, solutionsPerPage: 4 }], frontMatter: spec.frontMatter, startOnRight: false, solutions: false, trim: getTrim(spec.trim), paper: spec.paper }).limits!.max;
    let left = max;
    const sections = Array.from({ length: 6 }, (_, i) => {
      const count = Math.min(500, left);
      left -= count;
      return count > 0 ? section('sudoku', `s${i + 1}`, { count }) : null;
    }).filter((s): s is SectionSpec => s !== null);
    expect(left).toBe(0);
    expect(codes(layoutBook({ ...spec, sections }, context), 'page-count-too-high')).toEqual([]);
    const [issue] = codes(layoutBook({ ...spec, sections, dividerPages: true }, context), 'page-count-too-high');
    expect(issue!.message).toMatch(/section title pages/);
  });

  it('never advises a grid smaller than the smallest there is', () => {
    const spec = on({ trim: '5x8', largePrint: true, solutions: { include: true, perPage: 1 }, sections: [words('s1', 116, { gridSize: 10 })] });
    for (const issue of codes(layoutBook(spec, context), 'puzzles-dont-fit')) expect(issue.message).not.toMatch(/at most [1-9] ×/);
    expect(codes(layoutBook(spec, context), 'puzzles-dont-fit')).toHaveLength(1);
  });

  it('collapses white space in the line, as the page draws it', () => {
    const spec = on({ sections: [section('maze', 's1', { dividerLine: 'Ready,\tset,\u00a0\u00a0go' })] });
    expect(codes(layoutBook(spec, context), 'unsupported-character')).toEqual([]);
  });
});

describe('PDF', () => {
  const fonts = loadFontBytes();
  const texts = (els: readonly DrawnElement[]) => els.filter((e) => e.kind === 'text').map((e) => e as Extract<DrawnElement, { kind: 'text' }>);

  async function draw(spec: BookSpec) {
    const layout = layoutBook(spec, context);
    const plan = planJobs(layout, { wordLists });
    const results = resultsByLabel((await runJobNow({ jobId: 'dividers', items: plan.items, bookSeed: plan.bookSeed })) as PuzzleItem[]);
    const doc = await createBookDocument(layout, { fonts, creationDate: new Date('2026-10-29T00:00:00Z'), record: true });
    const pages = drawBook(doc, layout, results, { year: 2026 });
    return { layout, pages, bytes: await doc.save() };
  }

  const long = 'Warm Up With These Friendly Puzzles Before The Hard Ones';

  it.each([
    ['standard'],
    ['large print'],
  ])('draws the name and line inside the margins (%s)', async (name) => {
    const largePrint = name === 'large print';
    const spec = on({ trim: '6x9', largePrint, solutions: { include: true, perPage: 1 }, sections: [section('wordsearch', 's1', { gridSize: 10, wordsPerPuzzle: 8, title: long, dividerLine: 'Find every word, then turn the page.' }), section('sudoku', 's2', { title: '' })] });
    const { layout, pages, bytes } = await draw(spec);
    expect(layout.issues.filter((i) => i.severity === 'error')).toEqual([]);
    const [first, second] = dividers(layout);
    const drawn = texts(pages[first!.number - 1]!.elements!);
    expect(drawn.map((t) => t.text).join(' ')).toBe(`${long} Find every word, then turn the page.`);
    if (largePrint) for (const t of drawn) expect(t.size).toBeGreaterThanOrEqual(16);
    expect(texts(pages[second!.number - 1]!.elements!).map((t) => t.text)).toEqual(['Sudoku']);
    for (const page of dividers(layout)) expect(elementProblems(pages[page.number - 1]!.elements!, page.content, { largePrint })).toEqual([]);
    expect(pdfProblems(await inspectPdf(bytes), Array(layout.pageCount).fill(bookPageSize(layout.spec)))).toEqual([]);
  }, 60_000);
});
