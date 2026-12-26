import { beforeAll, describe, expect, it } from 'vitest';
import { inToPt, MARGIN_ALLOWANCES, marginsFor } from '@lib/kdp';
import type { DisplayOp } from '@lib/pdf/display-list';
import { elementProblems, loadFontBytes } from '@lib/pdf/__tests__/harness';
import { loadWordLists } from '@lib/wordlists/catalog';
import type { PuzzleItem } from '@lib/workers/protocol';
import { runJobNow } from '@lib/workers/run-now';
import { planJobs } from './jobs';
import { layoutBook, type BookLayout, type BookPage } from './layout';
import { bookLimits } from './limits';
import { bookPageList } from './page-drawing';
import { BORDER_CLEARANCE, BORDER_REACH, PAGE_STYLES } from './page-style';
import { resultsByLabel, type BookResults } from './render';
import { defaultBookSpec, defaultSection, parseSpec, serializeSpec, validateBookSpec, type BookSpec, type SectionSpec } from './spec';

const wordLists = Object.fromEntries(loadWordLists().map((list) => [list.id, list]));
const context = { wordLists, year: 2026 };
const section = (type: 'wordsearch' | 'sudoku' | 'maze', id: string, patch: Partial<SectionSpec> = {}) => ({ ...defaultSection(type, id), count: 4, ...patch }) as SectionSpec;
const book = (patch: Partial<BookSpec> = {}): BookSpec => ({
  ...defaultBookSpec(),
  title: 'Puzzles',
  author: 'A. Maker',
  blankPageStyle: 'notes',
  dividerPages: true,
  solutions: { include: true, perPage: 2 },
  sections: [section('wordsearch', 's1', { gridSize: 10, wordsPerPuzzle: 8 }), section('sudoku', 's2', { perPage: 2 }), section('maze', 's3', { perPage: 2, size: { cols: 8, rows: 8 } })],
  ...patch,
});

/** 5 × 8 holds one maze a page. */
const small = (patch: Partial<BookSpec> = {}): BookSpec => {
  const spec = book({ trim: '5x8', ...patch });
  return { ...spec, sections: spec.sections.map((s) => (s.type === 'maze' ? { ...s, perPage: 1 } : s)) };
};

const BOOKS: [string, BookSpec][] = [
  ['5 × 8', small()],
  ['5 × 8 with bleed, centred numbers', small({ bleed: true, pageNumbers: { show: true, position: 'centre' } })],
  ['8.5 × 11 large print', book({ trim: '8.5x11', largePrint: true })],
  ['8.27 × 11.69 with bleed, large print, no page numbers', book({ trim: '8.27x11.69', bleed: true, largePrint: true, pageNumbers: { show: false, position: 'outside' } })],
  ['8.5 × 11 with bleed', book({ trim: '8.5x11', bleed: true })],
  // Headings as wide as the page, and a title and a section name that wrap.
  [
    '5 × 8 large print, long headings',
    ((spec) => ({
      ...spec,
      title: 'The Very Big Weekend Puzzle Collection For Everyone',
      solutions: { include: true, perPage: 1 },
      sections: spec.sections.map((s) =>
        s.type === 'wordsearch'
          ? { ...s, words: { source: 'themes' as const, themes: ['animals', 'christmas-kids', 'st-patricks', 'thanksgiving-kids'] } }
          : { ...s, perPage: 1 as const, title: 'Number Puzzles For Quiet Afternoons' },
      ),
    }))(small({ largePrint: true })),
  ],
];

/** Lines or shapes one heading mark takes. */
const MARK_OPS: Record<string, number> = { line: 1, double: 2, corners: 1, rounded: 1 };

/** The headings a page has: each puzzle's, or the page's own (none on the copyright page or later solutions pages). */
function headingCount(layout: BookLayout, page: BookPage): number {
  if (page.kind === 'puzzles') return page.slots.length;
  if (page.kind === 'solutions') return page.heading ? 1 : 0;
  if (page.kind === 'copyright') return 0;
  if (page.kind === 'blank') return layout.spec.blankPageStyle === 'notes' ? 1 : 0;
  return 1;
}

describe('spec', () => {
  it('leaves the page style out unless chosen, so old files are byte-identical', () => {
    const old = serializeSpec(defaultBookSpec());
    expect(old).not.toContain('pageStyle');
    expect(serializeSpec({ ...defaultBookSpec(), pageStyle: 'none' as never })).toBe(old);
    expect(validateBookSpec({ ...defaultBookSpec(), pageStyle: 'none' }).issues).toEqual([]);
  });

  it('keeps a chosen style through a settings file without a version change', () => {
    for (const pageStyle of PAGE_STYLES) {
      const parsed = parseSpec(serializeSpec(book({ pageStyle })));
      expect(parsed.ok && parsed.spec.pageStyle).toBe(pageStyle);
      expect(parsed.ok && parsed.spec.specVersion).toBe(1);
    }
  });

  it('refuses an unknown style by name', () => {
    expect(validateBookSpec({ ...defaultBookSpec(), pageStyle: 'gold' }).issues.map((i) => i.path)).toEqual(['pageStyle']);
  });
});

it('keeps the border’s reach inside the room the recommended margins leave', () => {
  expect(BORDER_REACH).toBeLessThan(inToPt(Math.min(MARGIN_ALLOWANCES.edge, MARGIN_ALLOWANCES.gutter)));
  expect(BORDER_CLEARANCE).toBeGreaterThanOrEqual(4);
});

it('blocks export with minimum margins, drawing no border, until the style is None', () => {
  const spec = book({ margins: 'minimum', pageStyle: 'line' });
  const layout = layoutBook(spec, context);
  expect(layout.issues.filter((i) => i.code === 'page-style-no-room')).toMatchObject([{ severity: 'error', path: 'pageStyle' }]);
  expect(layoutBook({ ...spec, pageStyle: undefined }, context).issues.map((i) => i.code)).not.toContain('page-style-no-room');
  const page = layout.pages.find((p) => p.kind === 'title')!;
  const none = layoutBook({ ...spec, pageStyle: undefined }, context);
  expect(opsOf(layout, page, {})).toEqual(opsOf(none, none.pages[page.number - 1]!, {}));
});

function opsOf(layout: BookLayout, page: BookPage, results: BookResults): readonly DisplayOp[] {
  const placed = (s: { section: number; index: number }) => results[`${layout.spec.sections[s.section]!.id}-p${s.index + 1}`];
  return bookPageList(layout, page, { year: 2026, puzzle: placed }).list.ops;
}

/** Points along a path, curves sampled, with half the stroke's width. */
function points(op: Extract<DisplayOp, { op: 'path' }>): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  let at = { x: 0, y: 0 };
  let start = at;
  for (const c of op.commands) {
    const from = at;
    if (c.op === 'M') {
      at = start = { x: c.x, y: c.y };
      out.push(at);
      continue;
    }
    const to = c.op === 'Z' ? start : { x: c.x, y: c.y };
    for (let i = 1; i <= 24; i++) {
      const t = i / 24;
      const u = 1 - t;
      out.push(
        c.op === 'C'
          ? { x: u ** 3 * from.x + 3 * u * u * t * c.x1 + 3 * u * t * t * c.x2 + t ** 3 * c.x, y: u ** 3 * from.y + 3 * u * u * t * c.y1 + 3 * u * t * t * c.y2 + t ** 3 * c.y }
          : { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t },
      );
    }
    at = to;
  }
  return out;
}

/** The ops a style adds: what's left once the unstyled page's ops are matched off in order. */
function added(styled: readonly DisplayOp[], plain: readonly DisplayOp[]): DisplayOp[] {
  const extra: DisplayOp[] = [];
  let k = 0;
  for (const op of styled) {
    if (k < plain.length && JSON.stringify(op) === JSON.stringify(plain[k])) k++;
    else extra.push(op);
  }
  expect(k, 'every op of the unstyled page is still there, in order').toBe(plain.length);
  return extra;
}

describe.each(BOOKS)('%s', (_, spec) => {
  let plain: BookLayout;
  let results: BookResults;
  beforeAll(async () => {
    plain = layoutBook({ ...spec, dividerPages: true }, context);
    expect(plain.issues.filter((i) => i.severity === 'error')).toEqual([]);
    const jobs = planJobs(plain, context);
    results = resultsByLabel((await runJobNow({ jobId: 'book', bookSeed: jobs.bookSeed, items: jobs.items })) as PuzzleItem[]);
  }, 60_000);

  it.each(PAGE_STYLES)('%s changes no page, puzzle, limit or setting', (pageStyle) => {
    const styled = layoutBook({ ...spec, pageStyle }, context);
    expect(styled.issues).toEqual(plain.issues);
    expect({ ...styled, spec: undefined }).toEqual({ ...plain, spec: undefined });
    expect({ ...styled.spec, pageStyle: undefined }).toEqual({ ...plain.spec, pageStyle: undefined });
    expect(planJobs(styled, context)).toEqual(planJobs(plain, context));
    expect(bookLimits(styled, { wordLists })).toEqual(bookLimits(plain, { wordLists }));
  });

  it.each(PAGE_STYLES)('%s stays inside KDP’s margins and clear of everything on every page', (pageStyle) => {
    const styled = layoutBook({ ...spec, pageStyle }, context);
    const width = inToPt(plain.pageSize.width);
    const height = inToPt(plain.pageSize.height);
    const kdp = marginsFor({ pageCount: plain.pageCount, bleed: spec.bleed, profile: 'minimum' });
    for (const page of styled.pages) {
      const base = opsOf(plain, plain.pages[page.number - 1]!, results);
      const extra = added(opsOf(styled, page, results), base);
      const blank = page.kind === 'blank' && spec.blankPageStyle !== 'notes';
      expect(extra.length > 0, `page ${page.number}`).toBe(!blank);
      const { content } = page;
      let marks = 0;
      const left = inToPt(page.side === 'right' ? kdp.inside : kdp.outside);
      const right = width - inToPt(page.side === 'right' ? kdp.outside : kdp.inside);
      for (const op of extra) {
        expect(op.op).toBe('path');
        if (op.op !== 'path') continue;
        const half = (op.style.stroke?.width ?? 0) / 2;
        if (op.style.stroke) expect(op.style.stroke.width).toBeGreaterThanOrEqual(0.75);
        const pts = points(op);
        for (const p of pts) {
          expect(p.x - half, `page ${page.number}`).toBeGreaterThanOrEqual(left);
          expect(p.x + half).toBeLessThanOrEqual(right);
          expect(p.y - half).toBeGreaterThanOrEqual(inToPt(kdp.bottom));
          expect(p.y + half).toBeLessThanOrEqual(height - inToPt(kdp.top));
        }
        const inContent = pts.every((p) => p.x >= content.x && p.x <= content.x + content.width && p.y >= content.y && p.y <= content.y + content.height);
        if (inContent) marks++;
        else {
          // A border: every point of it clear of the content box.
          const clear = BORDER_CLEARANCE + half - 1e-6;
          for (const p of pts) {
            const dx = Math.max(content.x - p.x, 0, p.x - content.x - content.width);
            const dy = Math.max(content.y - p.y, 0, p.y - content.y - content.height);
            expect(Math.hypot(dx, dy), `page ${page.number}: ${p.x}, ${p.y}`).toBeGreaterThanOrEqual(clear);
          }
        }
      }
      expect(marks, `page ${page.number} (${page.kind}): a mark under every heading`).toBe(headingCount(styled, page) * MARK_OPS[pageStyle]!);
    }
  });
});

it('passes the PDF writer’s guards, and ornaments overlap nothing', async () => {
  const { createBookDocument, drawBook } = await import('./render');
  const fonts = await loadFontBytes();
  for (const [, spec] of [BOOKS[0]!, BOOKS[2]!, BOOKS.at(-1)!]) {
    for (const pageStyle of PAGE_STYLES) {
      const styled = layoutBook({ ...spec, pageStyle }, context);
      const jobs = planJobs(styled, context);
      const results = resultsByLabel((await runJobNow({ jobId: 'book', bookSeed: jobs.bookSeed, items: jobs.items })) as PuzzleItem[]);
      const draw = async (layout: BookLayout) => drawBook(await createBookDocument(layout, { fonts, creationDate: new Date(0), record: true }), layout, results, { year: 2026 });
      const [with_, without] = [await draw(styled), await draw(layoutBook(spec, context))];
      with_.forEach((page, i) => {
        const p = styled.pages[i]!;
        const before = without[i]!.elements.map((e) => JSON.stringify(e));
        const extra = page.elements.filter((e) => !before.includes(JSON.stringify(e)));
        const ornaments = extra.filter((e) => e.bbox.x >= p.content.x && e.bbox.x + e.bbox.width <= p.content.x + p.content.width);
        for (const o of ornaments) {
          for (const other of without[i]!.elements) {
            const a = o.bbox;
            const b = other.bbox;
            const overlap = a.x < b.x + b.width - 0.01 && b.x < a.x + a.width - 0.01 && a.y < b.y + b.height - 0.01 && b.y < a.y + a.height - 0.01;
            expect(overlap, `${pageStyle} page ${p.number}: ${JSON.stringify(other)}`).toBe(false);
          }
        }
        expect(elementProblems(ornaments, p.content, { largePrint: spec.largePrint })).toEqual([]);
      });
    }
  }
}, 120_000);
