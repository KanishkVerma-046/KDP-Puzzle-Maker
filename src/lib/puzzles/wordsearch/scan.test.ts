import { describe, expect, it } from 'vitest';
import { DIRECTION_VECTORS, DIRECTIONS, type Direction } from './directions';
import { findOccurrences } from './scan';

/** A 7×7 grid of Z with `word` written from (3, 3) in `direction`. */
function gridWith(word: string, direction: Direction, row = 3, col = 3): string[][] {
  const grid = Array.from({ length: 7 }, () => Array<string>(7).fill('Z'));
  const { dRow, dCol } = DIRECTION_VECTORS[direction];
  [...word].forEach((ch, i) => (grid[row + dRow * i][col + dCol * i] = ch));
  return grid;
}

describe('findOccurrences()', () => {
  it.each(DIRECTIONS)('finds a word written %s', (direction) => {
    const { dRow, dCol } = DIRECTION_VECTORS[direction];
    const found = findOccurrences(gridWith('CAT', direction), 'CAT');
    expect(found).toEqual([
      {
        start: { row: 3, col: 3 },
        direction,
        cells: [0, 1, 2].map((i) => ({ row: 3 + dRow * i, col: 3 + dCol * i })),
      },
    ]);
  });

  it('reports a palindrome once, not once per direction', () => {
    expect(findOccurrences(gridWith('ABA', 'E'), 'ABA')).toHaveLength(1);
  });

  it('finds every copy', () => {
    const grid = gridWith('CAT', 'E', 0, 0);
    grid[6][4] = 'C';
    grid[6][5] = 'A';
    grid[6][6] = 'T';
    expect(findOccurrences(grid, 'CAT').map((o) => o.start)).toEqual([
      { row: 0, col: 0 },
      { row: 6, col: 4 },
    ]);
  });

  it('finds nothing when the word is absent or too long', () => {
    expect(findOccurrences(gridWith('CAT', 'E'), 'DOG')).toEqual([]);
    expect(findOccurrences(gridWith('CAT', 'E'), 'ZZZZZZZZ')).toEqual([]);
  });
});
