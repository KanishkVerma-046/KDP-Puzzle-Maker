import { describe, expect, it } from 'vitest';
import { cell, PATTERN, withHoles } from './__tests__/fixtures';
import { countSolutions, solveSudoku } from './solver';

const EMPTY = new Array<number>(81).fill(0);

describe('countSolutions()', () => {
  it('returns 1 for a solved grid and a uniquely solvable puzzle', () => {
    expect(countSolutions(PATTERN)).toBe(1);
    // Row 0 emptied: each column is missing exactly one digit.
    expect(countSolutions(withHoles(PATTERN, [0, 1, 2, 3, 4, 5, 6, 7, 8]))).toBe(1);
  });

  it('returns 2 (the default limit) for an ambiguous puzzle', () => {
    expect(countSolutions(EMPTY)).toBe(2);
    // Swapping digits 1 and 2 everywhere gives another valid grid, so with every 1 and
    // 2 removed there are at least two solutions.
    const ones = PATTERN.flatMap((v, i) => (v === 1 || v === 2 ? [i] : []));
    expect(ones).toHaveLength(18);
    expect(countSolutions(withHoles(PATTERN, ones))).toBe(2);
    // Rows 0 and 1 emptied: columns 0, 3 and 6 can swap their two digits together.
    expect(countSolutions(withHoles(PATTERN, Array.from({ length: 18 }, (_, i) => i)))).toBe(2);
  });

  it('stops at the limit', () => {
    expect(countSolutions(EMPTY, 1)).toBe(1);
    expect(countSolutions(EMPTY, 5)).toBe(5);
  });

  it('returns 0 for a grid with conflicting givens or no solution', () => {
    const dupRow = EMPTY.slice();
    dupRow[0] = 5;
    dupRow[8] = 5;
    expect(countSolutions(dupRow)).toBe(0);
    const dupBox = EMPTY.slice();
    dupBox[cell(0, 0)] = 3;
    dupBox[cell(2, 2)] = 3;
    expect(countSolutions(dupBox)).toBe(0);
    // Cell (0,0) is empty but its row holds 1–8 and its column holds 9.
    const stuck = EMPTY.slice();
    for (let c = 1; c < 9; c++) stuck[cell(0, c)] = c;
    stuck[cell(5, 0)] = 9;
    expect(countSolutions(stuck)).toBe(0);
  });

  it('rejects malformed input', () => {
    expect(() => countSolutions([1, 2, 3])).toThrow(/81/);
    expect(() => countSolutions(EMPTY, 0)).toThrow(/limit/);
  });
});

describe('solveSudoku()', () => {
  it('solves a unique puzzle', () => {
    const holes = Array.from({ length: 30 }, (_, i) => i * 2);
    expect(solveSudoku(withHoles(PATTERN, holes))).toEqual(PATTERN);
  });

  it('does not modify its input', () => {
    const puzzle = withHoles(PATTERN, [0, 1, 2]);
    const copy = puzzle.slice();
    solveSudoku(puzzle);
    expect(puzzle).toEqual(copy);
  });

  it('throws when there is no solution or more than one', () => {
    const dup = EMPTY.slice();
    dup[0] = 5;
    dup[1] = 5;
    expect(() => solveSudoku(dup)).toThrow(/no solution/);
    expect(() => solveSudoku(EMPTY)).toThrow(/more than one solution/);
  });
});
