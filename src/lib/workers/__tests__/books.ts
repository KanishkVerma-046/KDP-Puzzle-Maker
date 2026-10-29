import { defaultBookSpec, defaultSection, type BookSpec, type SectionSpec } from '@lib/book/spec';

/** A small mixed book (6 × 9, 26 puzzles, an easiest-first sudoku section) for export tests. */
export const SMALL_BOOK: BookSpec = {
  ...defaultBookSpec(),
  title: 'Big Book of Word Search',
  trim: '6x9',
  solutions: { include: true, perPage: 4 },
  sections: [
    { ...defaultSection('wordsearch', 's1'), count: 6, words: { source: 'themes', themes: ['animals', 'ocean'] } },
    { ...defaultSection('sudoku', 's2'), count: 12, perPage: 4, difficulty: { easy: 50, hard: 50 }, order: 'easiest-first' },
    { ...defaultSection('maze', 's3'), count: 8, perPage: 2, audience: 'adults' },
  ] as SectionSpec[],
};
