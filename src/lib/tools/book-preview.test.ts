import { describe, expect, it } from 'vitest';
import { bookOrder, planJobs } from '@lib/book/jobs';
import { layoutBook, type BookLayout } from '@lib/book/layout';
import { bookPageSize } from '@lib/book/page-drawing';
import { getTrim, inToPt, INTERIOR } from '@lib/kdp';
import { defaultBookSpec, defaultSection, type BookSpec, type SectionSpec } from '@lib/book/spec';
import { loadWordLists } from '@lib/wordlists/catalog';
import type { PuzzleItem } from '@lib/workers/protocol';
import { deriveSeed } from '@lib/puzzles/rng';
import { runJobNow } from '@lib/workers/run-now';
import { rerollSection } from './builder';
import {
  itemsForPages,
  itemsToRun,
  jumpTargets,
  marginGuides,
  pageAnnouncement,
  pageMapKind,
  pageSide,
  pageTitle,
  previewKeys,
  slotPuzzles,
  spreadCount,
  spreadOf,
  spreadPages,
} from './book-preview';

const wordLists = Object.fromEntries(loadWordLists().map((list) => [list.id, list]));
const context = { wordLists, year: 2026 };

const ws = (id: string, patch: Partial<SectionSpec> = {}) => ({ ...defaultSection('wordsearch', id), count: 4, ...patch }) as SectionSpec;
const su = (id: string, patch: Partial<SectionSpec> = {}) => ({ ...defaultSection('sudoku', id), count: 5, ...patch }) as SectionSpec;
const mz = (id: string, patch: Partial<SectionSpec> = {}) => ({ ...defaultSection('maze', id), count: 3, ...patch }) as SectionSpec;
const book = (patch: Partial<BookSpec>): BookSpec => ({ ...defaultBookSpec(), title: 'Preview Book', author: 'A. Writer', ...patch });

const THREE = book({ sections: [ws('s1', { count: 12 }), su('s2', { count: 12, perPage: 2 }), mz('s3', { count: 8 })] });

describe('spreads', () => {
  it('puts page 1 alone on the right, then pairs an even left page with the odd right page after it', () => {
    expect(spreadPages(0, 24)).toEqual([1]);
    expect(spreadPages(1, 24)).toEqual([2, 3]);
    expect(spreadPages(5, 24)).toEqual([10, 11]);
    expect(spreadPages(12, 24)).toEqual([24]);
    expect(spreadCount(24)).toBe(13);
    expect(spreadPages(spreadCount(25) - 1, 25)).toEqual([24, 25]);
    for (let page = 1; page <= 24; page++) {
      const pages = spreadPages(spreadOf(page), 24);
      expect(pages).toContain(page);
      // Every spread is left (even) then right (odd).
      expect(pages.map(pageSide)).toEqual(pages.length === 2 ? ['left', 'right'] : [pageSide(page)]);
    }
  });

  it('matches the layout’s own sides', () => {
    const layout = layoutBook(THREE, context);
    for (const page of layout.pages) expect(pageSide(page.number)).toBe(page.side);
  });
});

describe('page names', () => {
  const layout = layoutBook(THREE, context);

  it('names every page, and announces it with its number', () => {
    const first = layout.pages.find((p) => p.kind === 'puzzles')!;
    expect(pageTitle(layout, layout.pages[0]!)).toBe('Title page');
    expect(pageTitle(layout, first)).toBe('Puzzle 1 (Word search)');
    expect(pageAnnouncement(layout, first)).toBe(`Page ${first.number} of ${layout.pageCount}: Puzzle 1 (Word search)`);
    const sudoku = layout.pages.find((p) => p.kind === 'puzzles' && p.type === 'sudoku')!;
    expect(pageTitle(layout, sudoku)).toBe('Puzzle 13 and Puzzle 14 (Sudoku)');
    const solutions = layout.pages.find((p) => p.kind === 'solutions')!;
    expect(pageTitle(layout, solutions)).toMatch(/^Solutions: Puzzle 1 to Puzzle \d+$/);
    const blank = layout.pages.find((p) => p.kind === 'blank');
    if (blank) expect(pageTitle(layout, blank)).toBe('Blank page');
    expect(layout.pages.map((p) => pageMapKind(p))).toContain('front');
  });

  it('jumps to the title page, each section’s first page and the solutions', () => {
    const targets = jumpTargets(layout);
    expect(targets.map((t) => t.label)).toEqual(['Title page', 'Section 1: Word Search', 'Section 2: Sudoku', 'Section 3: Maze', 'Solutions']);
    for (const t of targets.slice(1, 4)) {
      const page = layout.pages[t.page - 1]!;
      expect(page.kind).toBe('puzzles');
      expect(layout.pages.slice(0, t.page - 1).some((p) => p.kind === 'puzzles' && p.section === page.section)).toBe(false);
    }
    expect(layout.pages[targets.at(-1)!.page - 1]!.kind).toBe('solutions');
  });
});

describe('the puzzles a page needs', () => {
  it('only the slots of the pages shown, in a book that keeps generation order', () => {
    const layout = layoutBook(THREE, context);
    const plan = planJobs(layout, context);
    const pages = layout.pages.filter((p) => p.kind === 'puzzles' && p.type === 'sudoku').slice(1, 3);
    const needed = itemsForPages(plan, pages);
    expect(needed.map((k) => plan.items[k]!.label)).toEqual(['s2-p3', 's2-p4', 's2-p5', 's2-p6']);
    // Front matter and blank pages need none.
    expect(itemsForPages(plan, layout.pages.filter((p) => p.kind !== 'puzzles' && p.kind !== 'solutions'))).toEqual([]);
  });

  it('the whole section when it is sorted easiest first', () => {
    const spec = book({ sections: [su('s1', { count: 10, order: 'easiest-first', difficulty: { easy: 50, hard: 50 } }), ws('s2', { count: 14 })] });
    const layout = layoutBook(spec, context);
    const plan = planJobs(layout, context);
    const page = layout.pages.find((p) => p.kind === 'puzzles' && p.section === 0)!;
    expect(itemsForPages(plan, [page])).toHaveLength(10);
  });

  it('skips what is cached; a small sudoku brings the earlier ones of its size', () => {
    const spec = book({ sections: [su('s1', { count: 6, size: 6, difficulty: 'easy' } as Partial<SectionSpec>), ws('s2', { count: 4 }), su('s3', { count: 14, size: 6, difficulty: 'easy' } as Partial<SectionSpec>)] });
    const layout = layoutBook(spec, context);
    const plan = planJobs(layout, context);
    const keys = previewKeys(plan);
    const last = plan.items.length - 1;
    const run = itemsToRun(plan, keys, [last], () => false);
    expect(run.map((k) => plan.items[k]!.label)).toEqual([...plan.items.filter((i) => i.kind === 'sudoku').map((i) => i.label)]);
    expect(itemsToRun(plan, keys, [6], () => false)).toEqual([6]);
    expect(itemsToRun(plan, keys, [6, last], (key) => key === keys[last])).toEqual([6]);
  });
});

/** Runs the indices as one job, the way the preview does, into the cache. */
async function runInto(cache: Map<string, PuzzleItem>, plan: ReturnType<typeof planJobs>, keys: string[], indices: number[]) {
  if (indices.length === 0) return;
  const made = (await runJobNow({ jobId: 'preview', bookSeed: plan.bookSeed, items: indices.map((k) => plan.items[k]!) })) as PuzzleItem[];
  indices.forEach((k, i) => cache.set(keys[k]!, made[i]!));
}

describe('preview puzzles are the export’s', () => {
  it('page by page, in any order, every slot gets the puzzle the full job puts there', async () => {
    const spec = book({
      sections: [
        su('s1', { count: 8, size: 6, perPage: 4, difficulty: 'easy' } as Partial<SectionSpec>),
        ws('s2', { count: 6, perPage: 2 }),
        su('s3', { count: 8, perPage: 2, order: 'easiest-first', difficulty: { easy: 50, hard: 50 } }),
        su('s4', { count: 12, size: 4, perPage: 4, difficulty: 'easy' } as Partial<SectionSpec>),
        mz('s5', { count: 4 }),
      ],
    });
    const layout = layoutBook(spec, context);
    expect(layout.issues.filter((i) => i.severity === 'error')).toEqual([]);
    const plan = planJobs(layout, context);
    const full = (await runJobNow({ jobId: 'book', bookSeed: plan.bookSeed, items: plan.items })) as PuzzleItem[];
    const order = bookOrder(plan, full);
    const keys = previewKeys(plan);
    const cache = new Map<string, PuzzleItem>();
    // Pages visited back to front, a spread at a time.
    const pages = [...layout.pages].reverse();
    for (let i = 0; i < pages.length; i += 2) {
      const shown = pages.slice(i, i + 2);
      await runInto(cache, plan, keys, itemsToRun(plan, keys, itemsForPages(plan, shown), (key) => cache.has(key)));
      const lookup = slotPuzzles(plan, keys, (key) => cache.get(key));
      for (const page of shown) {
        for (const slot of page.slots) {
          const expected = full[order[slot.section]![slot.index]!]!;
          const got = lookup(slot);
          // Same puzzle: label, seed and result (`index` is the item's place in its own job).
          expect(got && { label: got.label, seed: got.seed, result: got.result }, slot.label).toEqual({ label: expected.label, seed: expected.seed, result: expected.result });
        }
      }
    }
  });

  it('where the job remakes repeated small sudoku (a 4 × 4 section past its 288-grid deck)', async () => {
    const spec = book({ sections: [su('s1', { count: 340, size: 4, perPage: 4, difficulty: 'easy' } as Partial<SectionSpec>)], solutions: { include: false, perPage: 6 } });
    const layout = layoutBook(spec, context);
    const plan = planJobs(layout, context);
    const full = (await runJobNow({ jobId: 'book', bookSeed: plan.bookSeed, items: plan.items })) as PuzzleItem[];
    // The test bites: the full job did remake some of the last puzzles.
    const remade = full.filter((item) => item.seed !== deriveSeed(plan.bookSeed, item.label));
    expect(remade.length).toBeGreaterThan(0);
    const keys = previewKeys(plan);
    const cache = new Map<string, PuzzleItem>();
    // One section in generation order: a slot's index is its job index.
    const page = layout.pages.find((p) => p.slots.some((slot) => slot.index === full.indexOf(remade[0]!)))!;
    await runInto(cache, plan, keys, itemsToRun(plan, keys, itemsForPages(plan, [page]), (key) => cache.has(key)));
    const lookup = slotPuzzles(plan, keys, (key) => cache.get(key));
    for (const slot of page.slots) {
      const expected = full[slot.index]!;
      expect(lookup(slot)?.seed, slot.label).toBe(expected.seed);
      expect(lookup(slot)?.result, slot.label).toEqual(expected.result);
    }
  });
});

describe('the cache key', () => {
  const keysOf = (layout: BookLayout) => {
    const plan = planJobs(layout, context);
    return plan.sections.map((s) => previewKeys(plan).slice(s.first, s.first + s.count));
  };

  it('changes only for the section that changed (settings or a reroll)', () => {
    const before = keysOf(layoutBook(THREE, context));
    const rerolled = keysOf(layoutBook(rerollSection(THREE, 's2'), context));
    expect(rerolled[0]).toEqual(before[0]);
    expect(rerolled[2]).toEqual(before[2]);
    expect(rerolled[1]!.some((k, i) => k === before[1]![i])).toBe(false);
    const bigger = keysOf(layoutBook({ ...THREE, sections: THREE.sections.map((s) => (s.id === 's3' ? ({ ...s, size: { cols: 14, rows: 18 } } as SectionSpec) : s)) }, context));
    expect([bigger[0], bigger[1]]).toEqual([before[0], before[1]]);
    expect(bigger[2]).not.toEqual(before[2]);
    // Moving a section keeps every puzzle (seeds follow ids), only the order of the keys.
    const moved = keysOf(layoutBook({ ...THREE, sections: [THREE.sections[1]!, THREE.sections[0]!, THREE.sections[2]!] }, context));
    expect(moved[0]).toEqual(before[1]);
    expect(moved[1]).toEqual(before[0]);
  });

  it('changes everywhere with the book seed', () => {
    const before = keysOf(layoutBook(THREE, context)).flat();
    const after = keysOf(layoutBook({ ...THREE, seed: THREE.seed + 1 }, context)).flat();
    expect(after.some((k, i) => k === before[i])).toBe(false);
  });
});

describe('margin guides', () => {
  it('put the gutter on the inside edge: left on right-hand pages, right on left-hand pages', () => {
    for (const bleed of [false, true]) {
      const layout = layoutBook({ ...THREE, bleed }, context);
      const size = bookPageSize(layout.spec);
      const bleedPt = bleed ? inToPt(INTERIOR.bleed) : 0;
      for (const page of layout.pages.slice(0, 8)) {
        const g = marginGuides(page, size, bleedPt);
        const inside = inToPt(layout.margins.inside);
        expect(g.gutter.width).toBeCloseTo(inside, 6);
        if (page.side === 'right') {
          expect(g.gutter.x).toBeCloseTo(0, 6);
          expect(g.content.x).toBeCloseTo(inside, 6);
        } else {
          expect(g.gutter.x + g.gutter.width).toBeCloseTo(size.width, 6);
          expect(g.trim.x).toBeCloseTo(bleedPt, 6);
        }
        expect(g.trim.width).toBeCloseTo(inToPt(getTrim(layout.spec.trim).width), 6);
        expect(g.trim.height).toBeCloseTo(inToPt(getTrim(layout.spec.trim).height), 6);
        // The band sits at the foot of the content box, only with page numbers on.
        expect(g.band).not.toBeNull();
        expect(g.band!.y + g.band!.height).toBeCloseTo(g.content.y + g.content.height, 6);
      }
    }
    const plain = layoutBook({ ...THREE, pageNumbers: { show: false, position: 'outside' } }, context);
    expect(marginGuides(plain.pages[4]!, bookPageSize(plain.spec), 0).band).toBeNull();
  });
});
