import { describe, expect, it } from 'vitest';
import { bookFileName, bookThemeIds, exportProgress, exportWeights } from './export';
import type { JobItem } from '@lib/workers/protocol';
import { defaultBookSpec, defaultSection, type SectionSpec } from './spec';

describe('bookFileName', () => {
  it('is the title as a slug, then the trim', () => {
    expect(bookFileName({ title: 'Big Book of Word Search', trim: '6x9' })).toBe('big-book-of-word-search-6x9.pdf');
    expect(bookFileName({ title: 'Sudoku & Mazes: Vol. 2!', trim: '8.5x11' })).toBe('sudoku-mazes-vol-2-8.5x11.pdf');
    expect(bookFileName({ title: 'Café Puzzles', trim: '5x8' })).toBe('cafe-puzzles-5x8.pdf');
  });

  it('falls back to “puzzle-book” when the title has no letters or digits', () => {
    expect(bookFileName({ title: '', trim: '8.5x11' })).toBe('puzzle-book-8.5x11.pdf');
    expect(bookFileName({ title: '© ★', trim: '6x9' })).toBe('puzzle-book-6x9.pdf');
  });
});

describe('bookThemeIds', () => {
  it('lists each theme a word search section uses once, and none for custom lists or other types', () => {
    const spec = {
      ...defaultBookSpec(),
      sections: [
        { ...defaultSection('wordsearch', 's1'), words: { source: 'themes', themes: ['animals', 'ocean'] } },
        { ...defaultSection('sudoku', 's2') },
        { ...defaultSection('wordsearch', 's3'), words: { source: 'themes', themes: ['ocean', 'garden'] } },
        { ...defaultSection('wordsearch', 's4'), words: { source: 'custom', list: ['CAT', 'DOG', 'EMU', 'OWL', 'YAK'] } },
      ] as SectionSpec[],
    };
    expect(bookThemeIds(spec)).toEqual(['animals', 'ocean', 'garden']);
  });

  it('reads the spec as the builder would: defaults filled in, bad input tolerated', () => {
    expect(bookThemeIds({})).toEqual(['animals']);
    expect(bookThemeIds(null)).toEqual(['animals']);
  });
});

describe('export progress', () => {
  const items = [
    { kind: 'sudoku', label: 's1-p1', options: { difficulty: 'expert' } },
    { kind: 'maze', label: 's2-p1', options: { cols: 10, rows: 12, algorithm: 'backtracker' } },
  ] satisfies JobItem[];

  it('splits one bar between the phases by their estimated cost', () => {
    const w = exportWeights(items, 10);
    expect(w.puzzles + w.pages + w.save).toBeCloseTo(1, 12);
    expect(w.puzzles).toBeGreaterThan(0);
    // More pages: a bigger share for drawing.
    expect(exportWeights(items, 100).pages).toBeGreaterThan(w.pages);
  });

  it('runs from 0 to the puzzles’ share, then on through the pages, with plain messages', () => {
    const w = exportWeights(items, 10);
    expect(exportProgress('puzzles', 0, 2, w)).toMatchObject({ fraction: 0, message: 'Making puzzles 0 of 2' });
    expect(exportProgress('puzzles', 2, 2, w).fraction).toBeCloseTo(w.puzzles, 12);
    expect(exportProgress('pages', 0, 10, w).fraction).toBeCloseTo(w.puzzles, 12);
    expect(exportProgress('pages', 10, 10, w)).toMatchObject({ message: 'Building pages 10 of 10' });
    // Saving is the rest of the bar, after the last page.
    expect(exportProgress('pages', 10, 10, w).fraction).toBeCloseTo(1 - w.save, 12);
  });
});
