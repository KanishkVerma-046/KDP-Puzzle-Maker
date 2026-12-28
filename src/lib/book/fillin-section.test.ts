import { describe, expect, it } from 'vitest';
import { elementProblems, inspectPdf, loadFontBytes, pdfProblems } from '@lib/pdf/__tests__/harness';
import { PAPERBACK_TRIMS } from '@lib/kdp';
import type { PuzzleItem } from '@lib/workers/protocol';
import { runJobNow } from '@lib/workers/run-now';
import { autoFit } from '@lib/tools/builder';
import { planJobs } from './jobs';
import { layoutBook, type BookLayout } from './layout';
import { bookLimits } from './limits';
import { bookPageSize } from './page-drawing';
import { createBookDocument, drawBook, resultsByLabel } from './render';
import { findTake, pushTake } from './replace';
import { defaultBookSpec, defaultSection, parseSpec, serializeSpec, validateBookSpec, type BookSpec, type FillinSectionSpec } from './spec';

const fillin = (patch: Partial<FillinSectionSpec> = {}): FillinSectionSpec => ({ ...defaultSection('fillin', 's1'), count: 4, ...patch });
const book = (sections: BookSpec['sections'], patch: Partial<BookSpec> = {}): BookSpec => ({ ...defaultBookSpec(), seed: 9, ...patch, sections });
const lay = (spec: BookSpec) => layoutBook(spec, { year: 2026 });
const plan = (spec: BookSpec) => planJobs(lay(spec));
const make = async (spec: BookSpec) => {
  const jobs = plan(spec);
  return (await runJobNow({ jobId: 't', bookSeed: jobs.bookSeed, items: jobs.items })) as PuzzleItem[];
};
const errors = (layout: BookLayout) => layout.issues.filter((i) => i.severity === 'error');
const fitted = (spec: BookSpec) => autoFit(spec, bookLimits(lay(spec))).spec;
const result = (item: PuzzleItem) => {
  if (item.kind !== 'fillin') throw new Error(item.kind);
  return item.result;
};

async function draw(spec: BookSpec) {
  const layout = lay(spec);
  expect(errors(layout)).toEqual([]);
  const results = await make(spec);
  const fonts = loadFontBytes();
  const doc = await createBookDocument(layout, { fonts, creationDate: new Date('2026-01-01T00:00:00Z'), record: true });
  const drawn = drawBook(doc, layout, resultsByLabel(results), { year: 2026 });
  const inspected = await inspectPdf(await doc.save());
  expect(pdfProblems(inspected, Array(layout.pageCount).fill(bookPageSize(layout.spec)))).toEqual([]);
  const pages = drawn.map((d) => d.elements!.flatMap((e) => (e.kind === 'text' ? [e] : [])));
  return { layout, results, drawn, pages };
}

describe('spec', () => {
  it('reads a section with its defaults and keeps it through a settings file at version 1', () => {
    const { spec, issues } = validateBookSpec({ sections: [{ type: 'fillin' }] });
    expect(issues).toEqual([]);
    expect(spec.sections[0]).toEqual(defaultSection('fillin', 's1'));
    expect(spec.sections[0]).toMatchObject({ title: 'Number Fill-In', size: 13, count: 50, perPage: 1 });
    const parsed = parseSpec(serializeSpec(book([fillin({ size: 17 })])));
    expect(parsed.ok && parsed.spec.sections[0]).toEqual(fillin({ size: 17 }));
    expect(parsed.ok && parsed.spec.specVersion).toBe(1);
  });

  it('refuses a bad grid size by path', () => {
    const { issues } = validateBookSpec({ sections: [{ type: 'fillin', size: 12 }] });
    expect(issues).toEqual([{ path: 'sections[0].size', message: 'Section 1 (Number Fill-In): the grid size must be 9, 11, 13, 15 or 17.' }]);
  });
});

describe('jobs', () => {
  it('seeds puzzles by section id, so twins differ and a moved section keeps its puzzles', async () => {
    const spec = book([fillin({ size: 9 }), fillin({ id: 's2', size: 9 })]);
    expect(plan(spec).items[0]).toEqual({ kind: 'fillin', label: 's1-p1', options: { size: 9 } });
    const items = await make(spec);
    expect(new Set(items.map((i) => result(i).rows.join())).size).toBe(8);
    const moved = await make(book([spec.sections[1]!, spec.sections[0]!]));
    expect(moved.slice(4).map((i) => i.result)).toEqual(items.slice(0, 4).map((i) => i.result));
  });

  it('replaces one puzzle and leaves the rest', async () => {
    const spec = book([fillin({ size: 9 })]);
    const jobs = plan(spec);
    const results = await make(spec);
    const found = await findTake(spec, jobs, 1, results[1]!, async (items) => (await runJobNow({ jobId: 'f', bookSeed: jobs.bookSeed, items })) as PuzzleItem[]);
    const after = await make(book([pushTake(spec.sections[0]!, 2, found!.of, found!.take)]));
    expect(after.filter((item, i) => JSON.stringify(item.result) !== JSON.stringify(results[i]!.result)).map((i) => i.label)).toEqual(['s1-p2']);
  });
});

describe('book', () => {
  it('draws the numbers on puzzle pages and the same puzzle’s digits on solution pages, in large print with title pages', async () => {
    const spec = fitted(book([fillin({ size: 9, count: 24, perPage: 4 }), fillin({ id: 's2', size: 13, count: 8 })], { largePrint: true, dividerPages: true }));
    const { layout, results, drawn, pages } = await draw(spec);
    const puzzles = layout.pages.filter((p) => p.kind === 'puzzles').flatMap((p) => pages[p.number - 1]!.map((t) => t.text));
    for (const item of results) for (const e of result(item).entries) expect(puzzles).toContain(e.number);
    const answers = layout.pages.filter((p) => p.kind === 'solutions').flatMap((p) => pages[p.number - 1]!.filter((t) => t.role === 'answer').map((t) => t.text));
    expect(answers.sort().join('')).toBe(results.flatMap((item) => [...result(item).rows.join('').replaceAll('.', '')]).sort().join(''));
    expect(pages.flat().map((t) => t.text)).toContain('How to Play Number Fill-In');
    for (const page of layout.pages) {
      // Compact answers: the thumbnails' digits may be 12 pt; every other text keeps 16.
      const elements = drawn[page.number - 1]!.elements!;
      expect(elementProblems(elements.filter((e) => !(page.kind === 'solutions' && e.role === 'answer')), page.content, { largePrint: true })).toEqual([]);
      if (page.kind === 'solutions') for (const e of elements) if (e.kind === 'text' && e.role === 'answer') expect(e.size).toBeGreaterThanOrEqual(12);
    }
  }, 20_000);

  it('offers only settings that export, on every trim', () => {
    for (const { id: trim } of PAPERBACK_TRIMS.trims) {
      for (const largePrint of [false, true]) {
        const start = fitted(book([fillin({ size: 9 })], { trim, largePrint }));
        const limits = bookLimits(lay(start));
        const section = limits.sections[0]!;
        for (const perPage of section.perPage) {
          const at = { ...start, sections: [{ ...(start.sections[0] as FillinSectionSpec), perPage }] };
          for (const size of bookLimits(lay(at)).sections[0]!.fillinSizes!) {
            const chosen = fitted({ ...at, sections: [{ ...(at.sections[0] as FillinSectionSpec), size }] });
            expect((chosen.sections[0] as FillinSectionSpec).size, `${trim} ${perPage} ${size}`).toBe(size);
            expect(errors(lay(chosen)).filter((i) => i.code !== 'page-count-too-low'), `${trim} ${largePrint} ${perPage} ${size}`).toEqual([]);
          }
        }
      }
    }
  }, 30_000);

  it('offers the smallest grid by name, with no “or smaller”', () => {
    const messages = errors(lay(book([fillin({ size: 17, perPage: 4 })], { trim: '6x9', largePrint: true }))).map((i) => i.message);
    expect(messages.join()).toContain('Choose a 9 × 9 grid and 1 puzzle per page.');
  });

  it('offers only counts per page that hold the longest puzzle number, in every section type that can', () => {
    const long = 'Number Fill-In Puzzles for Long Rainy Afternoons';
    const cases: [BookSpec['trim'], BookSpec['sections'][number]][] = [
      ['6x9', fillin({ size: 15, count: 40, perPage: 2, title: long })],
      // Fewer a page is more pages, so a wider gutter and a narrower page.
      ['6x9', fillin({ size: 15, count: 500, perPage: 2, title: `${long} Again` })],
      ['5.25x8', { ...defaultSection('sudoku', 's1'), count: 100, perPage: 4, title: long }],
      ['5.06x7.81', { ...defaultSection('maze', 's1'), count: 40, perPage: 2, title: 'Puzzles for Long Rainy Winter Afternoons' }],
    ];
    const refusals = (spec: BookSpec) => errors(lay(spec)).filter((i) => i.code === 'puzzles-dont-fit').map((i) => i.message);
    for (const [trim, section] of cases) {
      const spec = book([section], { trim, numbering: 'per-section', solutions: { include: false, perPage: 4 } });
      const [message] = refusals(spec);
      expect(message, section.type).toBeDefined();
      for (const n of message!.match(/; choose ([124](?: or [124])?)\./)?.[1]!.split(' or ') ?? []) {
        expect(refusals({ ...spec, sections: [{ ...section, perPage: Number(n) } as BookSpec['sections'][number]] }), message).toEqual([]);
      }
    }
  });

  it('leaves the solutions per page alone when only the grid has to shrink', () => {
    const after = fitted(book([fillin({ size: 17 })], { largePrint: true, solutions: { include: true, perPage: 4 } }));
    expect([(after.sections[0] as FillinSectionSpec).size, after.solutions.perPage]).toEqual([13, 4]);
  });

  it('refuses a grid the page can’t hold at the field, naming changes that work', () => {
    const spec = book([fillin({ size: 17 })], { largePrint: true });
    const issue = errors(lay(spec)).find((i) => i.code === 'puzzles-dont-fit')!;
    expect(issue).toMatchObject({ path: 'sections[0].size', section: 0 });
    expect(issue.message).toContain('a grid of 13 × 13 or smaller');
    expect(issue.message).toContain('large print off');
    expect(issue.message).not.toMatch(/undefined|null|trim size/);
    expect(bookLimits(lay(spec)).sections[0]!.fillinSizes).toEqual([9, 11, 13]);
    for (const patch of [{ size: 13 as const }, {}]) {
      expect(errors(lay(book([fillin({ size: 17, ...patch })], { largePrint: !!patch.size }))).filter((i) => i.code === 'puzzles-dont-fit')).toEqual([]);
    }
    expect((fitted(spec).sections[0] as FillinSectionSpec).size).toBe(13);
  });
});
