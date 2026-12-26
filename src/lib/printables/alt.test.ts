import { describe, expect, it } from 'vitest';
import { article, lowerTitle } from './alt';

describe('printable alt text', () => {
  it('uses “an” before 8, 11 and 18', () => {
    expect([8, 11, 18].map(article)).toEqual(['an', 'an', 'an']);
    expect([4, 6, 9, 10, 12, 15, 17].map(article)).toEqual(['a', 'a', 'a', 'a', 'a', 'a', 'a']);
  });
  it('lower-cases a title’s first letter unless it is a holiday’s name', () => {
    expect(lowerTitle('Christmas word search for kids')).toBe('Christmas word search for kids');
    expect(lowerTitle('St. Patrick’s Day word search for kids')).toBe('St. Patrick’s Day word search for kids');
    expect(lowerTitle('Easter word search for kids')).toBe('Easter word search for kids');
    expect(lowerTitle('Valentine word search for kids')).toBe('Valentine word search for kids');
    expect(lowerTitle('Thanksgiving word search pack (6 puzzles)')).toBe('Thanksgiving word search pack (6 puzzles)');
    expect(lowerTitle('Large print Christmas word search')).toBe('large print Christmas word search');
    expect(lowerTitle('Hard maze for adults')).toBe('hard maze for adults');
  });
});
