import { layoutBook } from '@lib/book/layout';
import { bookLimits } from '@lib/book/limits';
import { PUZZLES_PER_PAGE, type PuzzlesPerPage } from '@lib/book/plan';
import { defaultBookSpec, defaultSection, type BookSpec } from '@lib/book/spec';
import type { WordLists } from '@lib/book/sections';
import { minListPrice, printingCost, royalty } from '@lib/kdp';
import { MAX_GRID_SIZE } from '@lib/puzzles/wordsearch/limits';

/*
 * Worked numbers for the word search book guide, computed at build time from the book
 * builder's own layout and the KDP rules: how many pages a book comes to, what it costs
 * to print on Amazon.com, and which grids fit a page. Pure; the guide's tables draw them.
 */

/** Theme lists the worked books rotate through. */
export const EXAMPLE_THEMES = ['animals', 'ocean', 'garden'];
export const EXAMPLE_PUZZLES = 100;
export const EXAMPLE_PRICE = 9.99;

export interface ExampleBook {
  trim: '6x9' | '8.5x11';
  largePrint: boolean;
  gridSize: number;
  wordsPerPuzzle: number;
  perPage: PuzzlesPerPage;
  solutionsPerPage: number;
}

export const EXAMPLE_BOOKS: readonly ExampleBook[] = [
  { trim: '6x9', largePrint: false, gridSize: 15, wordsPerPuzzle: 15, perPage: 1, solutionsPerPage: 4 },
  { trim: '8.5x11', largePrint: false, gridSize: 15, wordsPerPuzzle: 15, perPage: 1, solutionsPerPage: 4 },
  { trim: '8.5x11', largePrint: false, gridSize: 15, wordsPerPuzzle: 15, perPage: 2, solutionsPerPage: 9 },
  { trim: '8.5x11', largePrint: true, gridSize: 13, wordsPerPuzzle: 12, perPage: 1, solutionsPerPage: 4 },
  { trim: '6x9', largePrint: true, gridSize: 13, wordsPerPuzzle: 12, perPage: 1, solutionsPerPage: 1 },
];

function bookSpec(book: ExampleBook, puzzles: number): BookSpec {
  return {
    ...defaultBookSpec(),
    trim: book.trim,
    largePrint: book.largePrint,
    solutions: { include: true, perPage: book.solutionsPerPage },
    sections: [
      {
        ...defaultSection('wordsearch', 's1'),
        count: puzzles,
        perPage: book.perPage,
        gridSize: book.gridSize,
        wordsPerPuzzle: book.wordsPerPuzzle,
        words: { source: 'themes', themes: EXAMPLE_THEMES },
      },
    ],
  };
}

export interface ExampleBookResult extends ExampleBook {
  pages: number;
  cost: number;
  minPrice: number;
  royalty: number;
}

/** The book as the builder lays it out. Throws when the builder would refuse it, so the guide can’t show it. */
export function exampleBook(book: ExampleBook, lists: WordLists, puzzles = EXAMPLE_PUZZLES): ExampleBookResult {
  const layout = layoutBook(bookSpec(book, puzzles), { wordLists: lists });
  const blocking = layout.issues.filter((issue) => issue.code !== 'blank-pages');
  if (blocking.length > 0) throw new Error(`Example book doesn’t lay out: ${blocking[0]!.message}`);
  const costed = printingCost('us', 'black-white', book.trim, layout.pages.length);
  if (!costed.ok) throw new Error(`No printing cost: ${costed.reason}`);
  return {
    ...book,
    pages: layout.pages.length,
    cost: costed.cost,
    minPrice: minListPrice('us', costed.cost),
    royalty: royalty('us', EXAMPLE_PRICE, costed.cost),
  };
}

export interface GridFit {
  trim: '6x9' | '8.5x11';
  largePrint: boolean;
  /** The largest grid at 1, 2 and 4 puzzles a page; null where that count doesn’t fit. */
  largest: (number | null)[];
}

/** The largest square grid the builder offers, by trim, print size and puzzles per page. */
export function gridFits(lists: WordLists): GridFit[] {
  return (['6x9', '8.5x11'] as const).flatMap((trim) =>
    [false, true].map((largePrint) => ({
      trim,
      largePrint,
      largest: PUZZLES_PER_PAGE.map((perPage) => {
        const spec = bookSpec(
          { trim, largePrint, gridSize: 10, wordsPerPuzzle: largePrint ? 12 : 15, perPage, solutionsPerPage: 1 },
          EXAMPLE_PUZZLES,
        );
        const limits = bookLimits(layoutBook(spec, { wordLists: lists }), { wordLists: lists }).sections[0]!;
        return limits.perPage.includes(perPage) && limits.maxGrid !== null ? Math.min(limits.maxGrid, MAX_GRID_SIZE) : null;
      }),
    })),
  );
}
