import { describe, expect, it } from 'vitest';
import { pageTitle, TITLE_MAX } from './page-title';

describe('pageTitle', () => {
  it('adds the site name', () => {
    expect(pageTitle('KDP Spine Calculator for Paperbacks', 'Puzzle Book Maker')).toBe('KDP Spine Calculator for Paperbacks | Puzzle Book Maker');
  });

  it(`keeps the title alone when the site name would take it past ${TITLE_MAX} characters`, () => {
    const lead = 'Free Sudoku Generator for Commercial Use';
    expect(`${lead} | Puzzle Book Maker`).toHaveLength(TITLE_MAX + 1);
    expect(pageTitle(lead, 'Puzzle Book Maker')).toBe(lead);
    // " | Abc" is 6 characters: 53 + 6 fits, 54 + 6 doesn't.
    expect(pageTitle('a'.repeat(TITLE_MAX - 6), 'Abc')).toHaveLength(TITLE_MAX);
    expect(pageTitle('a'.repeat(TITLE_MAX - 5), 'Abc')).toBe('a'.repeat(TITLE_MAX - 5));
  });

  it('is the site name alone without a title', () => {
    expect(pageTitle(undefined, 'Puzzle Book Maker')).toBe('Puzzle Book Maker');
  });
});
