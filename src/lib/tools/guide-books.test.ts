import { describe, expect, it } from 'vitest';
import { bookPreset } from '@lib/book/presets';
import { layoutBook } from '@lib/book/layout';
import { royalty } from '@lib/kdp';
import { loadWordLists } from '@lib/wordlists/catalog';
import { guideBook, kidsMaze, pageChoices, pageFit, priceForRoyalty, smallTypeSpinePages, spineRoom } from './guide-books';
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

describe('cover, page count and maze guide numbers', () => {
  it('finds the first even page count with room for 7 pt type on the spine', () => {
    expect([smallTypeSpinePages('black-white'), smallTypeSpinePages('black-cream')]).toEqual([100, 90]);
    expect(spineRoom(98, 'black-white')).toBeLessThan(7 / 72);
  });

  it('counts the planned book’s pages and what each change does', () => {
    const rows = Object.fromEntries(pageChoices(lists).map((r) => [r.label, r.pages]));
    expect(rows['As above']).toBe(112);
    expect(rows['9 solutions a page']).toBeLessThan(110);
    expect(rows['1 solution a page']).toBeGreaterThan(rows['As above']!);
    expect(rows['A title page before each section']).toBeGreaterThan(rows['As above']!);
  });

  it('gives the kids’ mazes the builder fits on each trim', () => {
    expect(kidsMaze('8.5x11', 'hard')).toMatchObject({ size: { cols: 14, rows: 18 }, shrunk: false, twoPerPage: false });
    expect(kidsMaze('8.5x11', 'easy').twoPerPage).toBe(true);
    for (const trim of ['5x8', '6x9', '8x10', '8.5x11'] as const) {
      for (const level of ['easy', 'medium', 'hard'] as const) expect(kidsMaze(trim, level).cell).toBeGreaterThanOrEqual(0.4);
    }
    const squares = (trim: '6x9', level: 'medium' | 'hard') => kidsMaze(trim, level).size.cols * kidsMaze(trim, level).size.rows;
    expect(squares('6x9', 'hard')).toBeLessThan(squares('6x9', 'medium'));
    expect(kidsMaze('6x9', 'hard', 'corners').size).toEqual({ cols: 12, rows: 14 });
  });

  it('matches the kids’ maze preset the guide describes', () => {
    const { spec } = bookPreset('kids-mazes')!;
    expect(spec.sections.map((s) => [s.count, s.perPage])).toEqual([[40, 2], [30, 1], [20, 1]]);
    expect(layoutBook(spec).pageCount).toBe(98);
  });
});
