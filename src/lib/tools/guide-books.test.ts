import { describe, expect, it } from 'vitest';
import { royalty } from '@lib/kdp';
import { loadWordLists } from '@lib/wordlists/catalog';
import { guideBook, pageFit, priceForRoyalty } from './guide-books';
import { EXAMPLE_BOOKS, exampleBook } from './word-search-book';

const lists = Object.fromEntries(loadWordLists().map((list) => [list.id, list]));

describe('priceForRoyalty', () => {
  it('is the lowest price that reaches the target', () => {
    for (const target of [0.5, 1, 2, 3, 4, 5]) {
      for (const cost of [2.3, 2.84, 3.21, 5.32]) {
        const price = priceForRoyalty(target, cost);
        expect(royalty('us', price, cost)).toBeGreaterThanOrEqual(target);
        for (let below = price - 0.01; below > price - 0.5; below -= 0.01) {
          expect(royalty('us', Number(below.toFixed(2)), cost)).toBeLessThan(target);
        }
      }
    }
  });
});

describe('guide books', () => {
  it('lays out what the builder offers and refuses what it does not', () => {
    const two = guideBook({ type: 'sudoku', trim: '8.5x11', mode: 'standard', perPage: 2 }, lists)!;
    const four = guideBook({ type: 'sudoku', trim: '8.5x11', mode: 'standard', perPage: 4 }, lists)!;
    expect(four.pages).toBeLessThan(two.pages);
    expect(guideBook({ type: 'wordsearch', trim: '6x9', mode: 'compact', perPage: 2 }, lists)).toBeNull();
  });

  it('agrees with the word search guide’s large print book', () => {
    const large = guideBook({ type: 'wordsearch', trim: '8.5x11', mode: 'compact', perPage: 1 }, lists)!;
    expect(large).toMatchObject({ pages: exampleBook(EXAMPLE_BOOKS[3]!, lists).pages, solutionsPerPage: 4 });
  });

  it('offers no more in large print than in standard print', () => {
    for (const trim of ['6x9', '8.5x11'] as const) {
      const standard = pageFit(trim, 'standard', lists);
      for (const mode of ['compact', 'full'] as const) {
        const large = pageFit(trim, mode, lists);
        expect(large.wordSearchGrid!).toBeLessThan(standard.wordSearchGrid!);
        expect(large.wordSearchPerPage).toEqual([1]);
        expect(large.sudokuPerPage.length).toBeLessThanOrEqual(standard.sudokuPerPage.length);
      }
    }
  });
});
