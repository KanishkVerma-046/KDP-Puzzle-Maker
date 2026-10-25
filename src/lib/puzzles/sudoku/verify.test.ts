import { describe, expect, it } from 'vitest';
import { generateSudoku } from './generate';
import type { SudokuResult } from './types';
import { verifySudoku } from './verify';

const fresh = (): SudokuResult => generateSudoku({ difficulty: 'medium', seed: 'verify' });
const problemsOf = (r: SudokuResult) => verifySudoku(r).problems.join('\n');

describe('verifySudoku()', () => {
  it('passes a generated puzzle', () => {
    expect(verifySudoku(fresh())).toEqual({ ok: true, problems: [] });
  });

  it('flags a solution that is not a valid full grid', () => {
    const r = fresh();
    [r.solution[0], r.solution[1]] = [r.solution[1], r.solution[1]];
    expect(verifySudoku(r).ok).toBe(false);
    expect(problemsOf(r)).toMatch(/[Ss]olution.*(row|column|box)/);
  });

  it('flags a given that does not match the solution', () => {
    const r = fresh();
    const i = r.puzzle.findIndex((v) => v !== 0);
    r.puzzle[i] = (r.puzzle[i] % 9) + 1;
    expect(problemsOf(r)).toMatch(new RegExp(`[Gg]iven.*cell ${i}`));
  });

  it('flags a puzzle with more than one solution', () => {
    const r = fresh();
    r.puzzle = r.puzzle.map((v, i) => (i < 40 ? 0 : v));
    expect(problemsOf(r)).toMatch(/more than one solution/);
  });

  it('flags a stored rating that differs from a fresh rating', () => {
    const r = fresh();
    r.rating = { ...r.rating, score: r.rating.score + 1 };
    expect(problemsOf(r)).toMatch(/[Rr]ating/);
  });

  it('flags a rating that does not match the requested difficulty', () => {
    const r = fresh();
    r.settings = { ...r.settings, difficulty: 'expert' };
    expect(problemsOf(r)).toMatch(/medium.*expert|expert.*medium/);
  });

  it('flags givens that break the requested symmetry', () => {
    const r = fresh();
    expect(r.settings.symmetry).toBe('rotational');
    const i = r.puzzle.findIndex((v, k) => v !== 0 && k !== 40);
    r.puzzle[i] = 0;
    expect(problemsOf(r)).toMatch(/symmetr/);
  });

  it('flags malformed grids without throwing', () => {
    const r = fresh();
    r.puzzle = r.puzzle.slice(0, 80);
    expect(() => verifySudoku(r)).not.toThrow();
    expect(problemsOf(r)).toMatch(/81/);
  });
});
