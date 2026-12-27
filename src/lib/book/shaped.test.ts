import { beforeAll, describe, expect, it } from 'vitest';
import { loadFontBytes } from '@lib/pdf/__tests__/harness';
import { SHAPE_MIN_THEME_WORDS, shapeCells } from '@lib/puzzles/wordsearch/shapes';
import { BOOK_LIMITS } from './spec';
import { autoFit } from '@lib/tools/builder';
import { loadWordLists } from '@lib/wordlists/catalog';
import type { PuzzleItem } from '@lib/workers/protocol';
import { runJobNow } from '@lib/workers/run-now';
import { planJobs } from './jobs';
import { layoutBook } from './layout';
import { bookLimits } from './limits';
import { bookPageList } from './page-drawing';
import { renderBook, resultsByLabel } from './render';
import { messageRoom } from './sections';
import { defaultBookSpec, defaultSection, validateBookSpec, type BookSpec, type WordSearchSectionSpec } from './spec';

const wordLists = Object.fromEntries(loadWordLists().map((list) => [list.id, list]));
const words = ['Tiger', 'Zebra', 'Camel', 'Otter', 'Giraffe', 'Panda', 'Walrus', 'Monkey', 'Parrot', 'Beaver'];
const section = (patch: Partial<WordSearchSectionSpec> = {}): WordSearchSectionSpec => ({
  ...defaultSection('wordsearch', 's1'),
  count: 24,
  gridSize: 15,
  wordsPerPuzzle: 8,
  words: { source: 'custom', list: words },
  shape: 'heart',
  ...patch,
});
const book = (patch: Partial<WordSearchSectionSpec> = {}, rest: Partial<BookSpec> = {}): BookSpec => ({ ...defaultBookSpec(), trim: '8.5x11', sections: [section(patch)], ...rest });
const laid = (spec: BookSpec) => layoutBook(spec, { wordLists });
const errors = (spec: BookSpec) => laid(spec).issues.filter((i) => i.severity === 'error');
const jobs = (spec: BookSpec) => planJobs(laid(spec), { wordLists });

describe('shaped grids in a book', () => {
  it('are off unless the section names a shape, and keep the spec version', () => {
    const { shape: _, ...square } = section();
    const plain = validateBookSpec({ ...book(), sections: [square] });
    expect('shape' in plain.spec.sections[0]!).toBe(false);
    expect(validateBookSpec(book()).spec.sections[0]).toMatchObject({ shape: 'heart' });
    const bad = validateBookSpec(book({ shape: 'moon' as never }));
    expect(bad.issues[0]!.path).toBe('sections[0].shape');
    expect('shape' in bad.spec.sections[0]!).toBe(false);
    expect(bad.spec.specVersion).toBe(defaultBookSpec().specVersion);
  });

  it('pass the shape to the puzzles, and leave square ones exactly as they were', () => {
    const { shape: _, ...square } = section();
    const plain = jobs({ ...book(), sections: [square] }).items;
    const shaped = jobs(book()).items;
    expect(plain.every((item) => !('shape' in item.options))).toBe(true);
    expect(shaped).toEqual(plain.map((item) => ({ ...item, options: { ...item.options, shape: 'heart' } })));
  });

  it('refuse a grid too small to show the shape, naming what to change', () => {
    const [issue, ...rest] = errors(book({ shape: 'star', gridSize: 11 }));
    expect(rest).toEqual([]);
    expect(issue).toMatchObject({ code: 'shape-too-small', path: 'sections[0].gridSize' });
    expect(issue!.message).toMatch(/star shape needs a grid of at least 13 × 13.*square/);
    expect(jobs(book({ shape: 'star', gridSize: 11 })).ok).toBe(false);
  });

  it('refuse a word longer than the shape’s longest line', () => {
    const list = [...words, 'Hippopotamusesss'];
    const [issue] = errors(book({ shape: 'star', difficulty: 'easy', words: { source: 'custom', list } }));
    expect(issue).toMatchObject({ code: 'word-too-long' });
    expect(issue!.message).toMatch(/“Hippopotamusesss” has 16 letters.*15 × 15 star grid.*longest line/);
  });

  it('leave theme words that no line of the shape holds out of the pool', () => {
    const items = jobs(book({ shape: 'star', gridSize: 13, difficulty: 'easy', words: { source: 'themes', themes: ['animals'] } })).items;
    for (const item of items) {
      if (item.kind !== 'wordsearch') continue;
      expect(Math.max(...item.options.words.map((w) => w.replace(/[^A-Za-z]/g, '').length))).toBeLessThanOrEqual(13);
    }
  });

  it('promise a hidden message only the shape’s cells', () => {
    const taken = [...words].map((w) => w.length).sort((a, b) => b - a).slice(0, 8).reduce((a, b) => a + b, 0);
    expect(messageRoom(section(), wordLists)).toBe(shapeCells('heart', 15) - taken);
  });

  it('let only a shaped theme section take fewer words: never a square, nor the seller’s own words', () => {
    const counts = (spec: BookSpec) => jobs(spec).items.map((i) => (i.kind === 'wordsearch' ? i.options.fallbackWordCounts : undefined));
    expect(counts(book({ wordsPerPuzzle: 8, words: { source: 'themes', themes: ['animals'] } }))[0]).toEqual([7, 6, 5]);
    expect(SHAPE_MIN_THEME_WORDS).toBe(BOOK_LIMITS.words.min);
    expect(counts(book({ shape: undefined, words: { source: 'themes', themes: ['animals'] } })).every((c) => c === undefined)).toBe(true);
    expect(counts(book({ words: { source: 'custom', list: [...words] } })).every((c) => c === undefined)).toBe(true);
  });

  it('are not shrunk by auto-fit below the size their shape needs', () => {
    const spec = book({ shape: 'star', gridSize: 20 }, { trim: '5x8', largePrint: true });
    const layout = laid(spec);
    const fitted = autoFit(layout.spec, bookLimits(layout, { wordLists }));
    const max = bookLimits(layout, { wordLists }).sections[0]!.maxGrid!;
    expect(max).toBeLessThan(13);
    expect(fitted.spec.sections[0]).toMatchObject({ gridSize: 20, shape: 'star' });
    expect(errors(spec)[0]!.message).toMatch(/13 × 13/);
  });

  describe('exported', () => {
    let fonts: ReturnType<typeof loadFontBytes>;
    beforeAll(() => {
      fonts = loadFontBytes();
    });

    it('draws every puzzle and solution in its shape, with clues and hidden messages', async () => {
      const spec = book(
        { count: 24, perPage: 2, messages: ['Well done'], clues: words.map((w, i) => `${w}: Clue ${i}`) },
        { solutions: { ...defaultBookSpec().solutions, perPage: 2 } },
      );
      const layout = laid(spec);
      expect(layout.issues.filter((i) => i.severity === 'error')).toEqual([]);
      const plan = planJobs(layout, { wordLists });
      const items = (await runJobNow({ jobId: 'k', bookSeed: plan.bookSeed, items: plan.items })) as PuzzleItem[];
      for (const item of items) if (item.kind === 'wordsearch') expect(item.result.settings.shape).toBe('heart');
      let letters = 0;
      for (const page of layout.pages.filter((p) => p.kind === 'puzzles' || p.kind === 'solutions')) {
        const { list } = bookPageList(layout, page, { year: 2026, puzzle: (s) => items[s.index] });
        letters += list.ops.filter((e) => e.op === 'text' && /^[A-Z]$/.test(e.text)).length;
      }
      expect(letters).toBe(48 * shapeCells('heart', 15));
      expect((await renderBook(layout, resultsByLabel(items), { fonts, creationDate: new Date('2026-01-01') })).length).toBeGreaterThan(1000);
    }, 120_000);
  });
});
