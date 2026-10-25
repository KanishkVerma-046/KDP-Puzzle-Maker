import { describe, expect, it } from 'vitest';
import { PATTERN } from './__tests__/fixtures';
import { geometry, SUDOKU_9X9 } from './geometry';
import { sudokuFromString, sudokuToString } from './grid';

describe('geometry()', () => {
  const g = geometry(SUDOKU_9X9);

  it('derives the 9×9 layout from box rows and box cols', () => {
    expect(g.n).toBe(9);
    expect(g.cellCount).toBe(81);
    expect(g.full).toBe(0x1ff);
    expect(g.units).toHaveLength(27);
    for (const unit of g.units) expect(unit).toHaveLength(9);
    // Rows, then columns, then boxes.
    expect(g.units[0]).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(g.units[9]).toEqual([0, 9, 18, 27, 36, 45, 54, 63, 72]);
    expect(g.units[18]).toEqual([0, 1, 2, 9, 10, 11, 18, 19, 20]);
    expect(g.units[26]).toEqual([60, 61, 62, 69, 70, 71, 78, 79, 80]);
  });

  it('gives every cell 20 peers', () => {
    for (let i = 0; i < 81; i++) {
      expect(g.peers[i]).toHaveLength(20);
      expect(g.peers[i]).not.toContain(i);
    }
    expect(g.isPeer(0, 80)).toBe(false);
    expect(g.isPeer(0, 8)).toBe(true);
    expect(g.isPeer(0, 20)).toBe(true);
  });

  it('is not hard-coded to 9: a 6×6 grid has 2×3 boxes', () => {
    const six = geometry({ boxRows: 2, boxCols: 3 });
    expect(six.n).toBe(6);
    expect(six.units[12]).toEqual([0, 1, 2, 6, 7, 8]);
    expect(six.peers[0]).toHaveLength(5 + 5 + 2);
  });

  it('rejects impossible sizes', () => {
    expect(() => geometry({ boxRows: 0, boxCols: 3 })).toThrow(/box/);
    expect(() => geometry({ boxRows: 5, boxCols: 5 })).toThrow(/25/);
  });
});

describe('sudokuToString() / sudokuFromString()', () => {
  it('round-trips a grid in the 81-character format, "." for empty', () => {
    const grid = PATTERN.slice();
    grid[0] = 0;
    grid[80] = 0;
    const text = sudokuToString(grid);
    expect(text).toHaveLength(81);
    expect(text.startsWith('.234')).toBe(true);
    expect(text.endsWith('.')).toBe(true);
    expect(sudokuFromString(text)).toEqual(grid);
  });

  it('reads "0" as empty and ignores whitespace', () => {
    const text = sudokuToString(PATTERN).replace(/^1/, '0');
    const spaced = text.replace(/(.{9})/g, '$1\n  ');
    expect(sudokuFromString(spaced)).toEqual([0, ...PATTERN.slice(1)]);
  });

  it('rejects a wrong length or a bad character', () => {
    expect(() => sudokuFromString('123')).toThrow(/81.*3/);
    expect(() => sudokuFromString('x'.repeat(81))).toThrow(/"x"/);
  });

  it('rejects a grid that is not 81 digits from 0 to 9', () => {
    expect(() => sudokuToString([1, 2, 3])).toThrow(/81/);
    expect(() => sudokuToString([10, ...PATTERN.slice(1)])).toThrow(/10/);
  });
});
