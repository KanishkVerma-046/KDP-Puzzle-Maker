import { describe, expect, it } from 'vitest';
import { cluesOf } from './clues';
import { generateNonogram, pickPictures } from './generate';
import { NONOGRAM_MAX_RUNS, NONOGRAM_SIZES } from './limits';
import { NONOGRAM_PICTURES } from './pictures';
import { solveLine, solveNonogram } from './solve';
import { verifyNonogram } from './verify';

describe('line solver', () => {
  it('settles what every placement shares', () => {
    expect(solveLine([-1, -1, -1, -1, -1], [3])).toEqual([-1, -1, 1, -1, -1]);
    expect(solveLine([-1, -1, -1], [])).toEqual([0, 0, 0]);
    expect(solveLine([-1, 0, -1], [3])).toBeNull();
    expect(solveLine([1, -1, -1, -1], [2])).toEqual([1, 1, 0, 0]);
  });

  it('refuses a puzzle with two solutions', () => {
    expect(solveNonogram([[1], [1]], [[1], [1]]).solved).toBe(false);
  });

  it('agrees with brute force on every line of 8', () => {
    for (let bits = 0; bits < 256; bits++) {
      const line = Array.from({ length: 8 }, (_, i) => ((bits >> i) & 1 ? '#' : '.')).join('');
      const runs = cluesOf([line]).rowClues[0]!;
      const same = Array.from({ length: 256 }, (_, b) => b).filter((b) => cluesOf([Array.from({ length: 8 }, (_, i) => ((b >> i) & 1 ? '#' : '.')).join('')]).rowClues[0]!.join() === runs.join());
      const forced = Array.from({ length: 8 }, (_, i) => (same.every((b) => (b >> i) & 1) ? 1 : same.some((b) => (b >> i) & 1) ? -1 : 0));
      expect(solveLine(Array(8).fill(-1), runs)).toEqual(forced);
    }
  });
});

describe('picture set', () => {
  it.each(NONOGRAM_SIZES)('every %d picture is named, sized and solves line by line', (size) => {
    const pictures = NONOGRAM_PICTURES[size];
    expect(new Set(pictures.map((p) => p.id)).size).toBe(pictures.length);
    expect(new Set(pictures.map((p) => p.name)).size).toBe(pictures.length);
    const failed = pictures.filter((p) => !verifyNonogram(generateNonogram({ size, picture: p.id, seed: 1 })).ok);
    expect(failed.map((p) => p.id)).toEqual([]);
  });

  it('gives different pictures, the same for the same seed', () => {
    const picked = pickPictures(10, NONOGRAM_PICTURES[10].length, 7);
    expect(new Set(picked).size).toBe(picked.length);
    expect(pickPictures(10, 3, 7)).toEqual(picked.slice(0, 3));
    expect(() => pickPictures(20, 50, 1)).toThrow(/There are \d+ pictures/);
  });
});

describe('random patterns', () => {
  it.each(NONOGRAM_SIZES)('%d: one solution, mirrored, within the numbers a page plans for', (size) => {
    for (let seed = 0; seed < 25; seed++) {
      const made = generateNonogram({ size, source: 'random', seed });
      expect(verifyNonogram(made)).toEqual({ ok: true, problems: [] });
      expect(made.rows.every((row) => row === [...row].reverse().join(''))).toBe(true);
      expect(Math.max(...[...made.rowClues, ...made.colClues].map((r) => r.length))).toBeLessThanOrEqual(NONOGRAM_MAX_RUNS[size]);
    }
  });

  it('golden: a fixed seed gives fixed output', () => {
    expect(generateNonogram({ size: 10, source: 'random', seed: 2026 }).rows).toMatchSnapshot();
    expect(pickPictures(10, 6, 2026)).toMatchSnapshot();
  });
});
