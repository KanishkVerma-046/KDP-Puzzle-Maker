import { signal } from '@preact/signals';
import { describe, expect, it } from 'vitest';
import type { BookLayout } from '@lib/book/layout';
import { layoutBook } from '@lib/book/layout';
import { defaultBookSpec, defaultSection, type BookSpec, type SectionSpec } from '@lib/book/spec';
import { rerollSection } from '@lib/tools/builder';
import { loadWordLists } from '@lib/wordlists/catalog';
import type { PuzzleClient } from '@lib/workers/client';
import type { Job, PuzzleItem } from '@lib/workers/protocol';
import { runJobNow } from '@lib/workers/run-now';
import { createBookPreview } from './preview';

/*
 * The preview makes only the puzzles of the pages on screen and the next view, through the
 * client it is given (a fake here, counting jobs), and a change to one section remakes only
 * that section's puzzles.
 */

const wordLists = Object.fromEntries(loadWordLists().map((list) => [list.id, list]));
const ws = (id: string, patch: Partial<SectionSpec> = {}) => ({ ...defaultSection('wordsearch', id), count: 4, ...patch }) as SectionSpec;
const su = (id: string, patch: Partial<SectionSpec> = {}) => ({ ...defaultSection('sudoku', id), count: 5, ...patch }) as SectionSpec;
const mz = (id: string, patch: Partial<SectionSpec> = {}) => ({ ...defaultSection('maze', id), count: 3, ...patch }) as SectionSpec;
const SPEC: BookSpec = { ...defaultBookSpec(), title: 'Preview Book', sections: [ws('s1', { count: 10 }), su('s2', { count: 12, perPage: 2 }), mz('s3', { count: 6 })] };

function setup(spec: BookSpec = SPEC) {
  const jobs: Job[] = [];
  const client: PuzzleClient = {
    async run(job, callbacks = {}) {
      jobs.push(job);
      const items = (await runJobNow(job)) as PuzzleItem[];
      for (const item of items) callbacks.onItem?.(item);
      return items;
    },
    dispose() {},
  };
  const layout = signal<BookLayout | null>(layoutBook(spec, { wordLists }));
  const lists = signal(wordLists);
  const preview = createBookPreview({ layout, lists, createClient: () => client });
  const labels = () => jobs.map((job) => job.items.map((item) => item.label));
  return { jobs, labels, layout, preview };
}

const firstPage = (layout: BookLayout, section: number) => layout.pages.find((p) => p.kind === 'puzzles' && p.section === section)!.number;

describe('the book preview', () => {
  it('makes no puzzle for front matter', async () => {
    const { jobs, preview } = setup();
    preview.start();
    await preview.whenIdle();
    expect(jobs).toEqual([]);
    preview.dispose();
  });

  it('makes the puzzles of the page in view, then the next page’s, on phones', async () => {
    const { labels, layout, preview } = setup();
    preview.start();
    preview.goTo(firstPage(layout.value!, 1) + 1);
    await preview.whenIdle();
    // Sudoku 2 a page: the second sudoku page (puzzles 3 and 4), then the third (5 and 6).
    expect(labels()).toEqual([
      ['s2-p3', 's2-p4'],
      ['s2-p5', 's2-p6'],
    ]);
    // The pages in view now draw from the cache.
    for (const page of preview.shown.value) for (const slot of layout.value!.pages[page - 1]!.slots) expect(preview.puzzleFor.value(slot)).toBeDefined();
    preview.dispose();
  });

  it('on wide screens, the spread in view, then the next spread', async () => {
    const { labels, layout, preview } = setup();
    preview.wide.value = true;
    preview.start();
    const first = firstPage(layout.value!, 0);
    preview.goTo(first);
    await preview.whenIdle();
    const shown = preview.shown.value;
    expect(shown).toHaveLength(2);
    expect(shown[0]! % 2).toBe(0);
    const slotsOf = (pages: number[]) => pages.flatMap((n) => layout.value!.pages[n - 1]!.slots.map((slot) => slot.label));
    expect(labels()[0]!.length).toBe(slotsOf(shown).length);
    // Nothing else: the next spread (prefetched) and no more.
    expect(labels().flat().length).toBe(slotsOf([...shown, ...preview.upcoming.value]).length);
    // Back a spread: only what wasn't made yet.
    const before = labels().length;
    preview.previous();
    await preview.whenIdle();
    expect(labels().slice(before).flat().every((label) => !labels().slice(0, before).flat().includes(label))).toBe(true);
    preview.dispose();
  });

  it('remakes only the rerolled section’s puzzles', async () => {
    const { labels, layout, preview } = setup();
    preview.start();
    const pages = [firstPage(layout.value!, 0), firstPage(layout.value!, 1)];
    for (const n of pages) {
      preview.goTo(n);
      await preview.whenIdle();
    }
    const before = labels().length;
    const keysBefore = preview.keys.value;
    layout.value = layoutBook(rerollSection(SPEC, 's2'), { wordLists });
    for (const n of pages) {
      preview.goTo(n);
      await preview.whenIdle();
    }
    const after = labels().slice(before).flat();
    expect(after.length).toBeGreaterThan(0);
    expect(after.every((label) => label.startsWith('s2-v1-'))).toBe(true);
    // The word search section's puzzles are still cached under the same keys.
    const s1 = preview.plan.value!.sections[0]!;
    expect(preview.keys.value.slice(s1.first, s1.first + s1.count)).toEqual(keysBefore.slice(s1.first, s1.first + s1.count));
    expect(preview.isCached(preview.keys.value[s1.first]!)).toBe(true);
    preview.dispose();
  });

  it('turns pages by view, and keeps the page inside the book', () => {
    const { layout, preview } = setup();
    const count = layout.value!.pageCount;
    preview.wide.value = true;
    expect(preview.shown.value).toEqual([1]);
    preview.next();
    expect(preview.shown.value).toEqual([2, 3]);
    preview.next();
    expect(preview.shown.value).toEqual([4, 5]);
    preview.previous();
    preview.previous();
    expect(preview.shown.value).toEqual([1]);
    preview.last();
    expect(preview.shown.value.at(-1)).toBe(count);
    preview.goTo(count + 40);
    expect(preview.page.value).toBe(count);
    preview.wide.value = false;
    preview.goTo(0);
    expect(preview.shown.value).toEqual([1]);
    preview.next();
    expect(preview.shown.value).toEqual([2]);
  });
});
