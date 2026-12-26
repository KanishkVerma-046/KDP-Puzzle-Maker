import { describe, expect, it } from 'vitest';
import { loadWordLists } from '@lib/wordlists/catalog';
import { EXAMPLE_BOOKS, exampleBook, gridFits } from './word-search-book';

const lists = Object.fromEntries(loadWordLists().map((list) => [list.id, list]));

describe('word search book guide numbers', () => {
  it('lays out every worked book with no blocking issue', () => {
    const rows = EXAMPLE_BOOKS.map((book) => exampleBook(book, lists));
    for (const row of rows) {
      expect(row.pages % 2).toBe(0);
      expect(row.pages).toBeGreaterThan(50);
      expect(row.cost).toBeGreaterThan(0);
    }
    // Two a page and more solutions a page make a shorter book than one a page.
    expect(rows[2]!.pages).toBeLessThan(rows[1]!.pages);
  });

  it('offers at least one puzzle a page everywhere, and fewer in large print', () => {
    for (const fit of gridFits(lists)) {
      expect(fit.largest[0]).not.toBeNull();
      if (fit.largePrint) expect(fit.largest[1]).toBeNull();
    }
  });
});
