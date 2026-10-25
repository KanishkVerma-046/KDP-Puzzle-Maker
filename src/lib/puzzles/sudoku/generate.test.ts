import { describe, expect, it } from 'vitest';
import { expectDeterministic, forEachSeed } from '../__tests__/helpers';
import { EASY_CLUE_RANGE, generateSudoku, MIN_CLUES, SUDOKU_OUTPUT_VERSION } from './generate';
import { sudokuToString } from './grid';
import { countSolutions } from './solver';
import type { SudokuDifficulty, SudokuOptions, SudokuResult } from './types';
import { verifySudoku } from './verify';

const DIFFICULTIES: readonly SudokuDifficulty[] = ['easy', 'medium', 'hard', 'expert'];

/** Puzzles per difficulty in the bulk test: 500 in all, weighted toward easy and medium. */
const BULK: Record<SudokuDifficulty, number> = { easy: 200, medium: 180, hard: 80, expert: 40 };

/** Generous time budgets per puzzle (ms); only far-off performance fails. */
const BUDGET: Record<SudokuDifficulty, { average: number; worst: number }> = {
  easy: { average: 200, worst: 2_000 },
  medium: { average: 400, worst: 4_000 },
  hard: { average: 2_000, worst: 20_000 },
  expert: { average: 5_000, worst: 40_000 },
};

const isSymmetric = (puzzle: readonly number[]) =>
  puzzle.every((v, i) => (v === 0) === (puzzle[80 - i] === 0));

/** Every property the engine promises, checked independently of verifySudoku too. */
function expectValidPuzzle(result: SudokuResult, options: SudokuOptions) {
  expect(verifySudoku(result)).toEqual({ ok: true, problems: [] });
  expect(countSolutions(result.puzzle)).toBe(1);
  expect(result.rating.difficulty).toBe(options.difficulty);
  expect(result.rating.clueCount).toBe(result.puzzle.filter((v) => v !== 0).length);
  expect(result.rating.clueCount).toBeGreaterThanOrEqual(MIN_CLUES[options.difficulty]);
  result.puzzle.forEach((v, i) => {
    if (v !== 0) expect(v).toBe(result.solution[i]);
  });
  if ((options.symmetry ?? 'rotational') === 'rotational') {
    expect(isSymmetric(result.puzzle), 'givens are 180° symmetric').toBe(true);
  }
}

describe('generateSudoku()', () => {
  describe.each(DIFFICULTIES)('%s', (difficulty) => {
    it(`makes ${BULK[difficulty]} valid, unique, correctly rated puzzles`, { timeout: 600_000 }, () => {
      const times: number[] = [];
      const attempts: number[] = [];
      const scores: number[] = [];
      forEachSeed(BULK[difficulty], (seed) => {
        const options = { difficulty, seed };
        const started = performance.now();
        const result = generateSudoku(options);
        times.push(performance.now() - started);
        attempts.push(result.attempts);
        scores.push(result.rating.score);
        expectValidPuzzle(result, options);
      });

      const average = times.reduce((a, b) => a + b, 0) / times.length;
      const worst = Math.max(...times);
      const meanAttempts = attempts.reduce((a, b) => a + b, 0) / attempts.length;
      console.log(
        `sudoku ${difficulty}: ${times.length} puzzles, average ${average.toFixed(1)} ms, ` +
          `worst ${worst.toFixed(0)} ms, attempts average ${meanAttempts.toFixed(1)} ` +
          `(max ${Math.max(...attempts)}), score ${Math.min(...scores)}–${Math.max(...scores)}`,
      );
      expect(average).toBeLessThan(BUDGET[difficulty].average);
      expect(worst).toBeLessThan(BUDGET[difficulty].worst);
    });
  });

  it('matches the golden puzzles', () => {
    // GOLDEN VALUES. Do not edit to make a failing test pass: sellers regenerate books
    // from seeds, so any change here changes puzzles that are already published. An
    // intended change bumps SUDOKU_OUTPUT_VERSION and gets a CHANGELOG.md entry.
    const golden: Record<SudokuDifficulty, string> = {
      easy: '31.4.....5..239..8.291.5...93...7.6.6479.1283.8.3...95...6.382.1..548..6.....2.49',
      medium: '.983..6......2.4...3..9...826..4.8....4...2....9.5..439...8..7...1.6......7..952.',
      hard: '.58..1..9....6..5...3...47...9..574..874.651..641..9...75...1...3..1....8..5..36.',
      expert: '..51...8.98.6.2...4.28.....82......5.7.....1.3......46.....94.1...7.5.68.6...15..',
    };
    for (const difficulty of DIFFICULTIES) {
      const result = generateSudoku({ difficulty, seed: `golden-${difficulty}` });
      expect(sudokuToString(result.puzzle), difficulty).toBe(golden[difficulty]);
    }
  });

  it('is deterministic for number and string seeds', () => {
    expectDeterministic((seed) => generateSudoku({ difficulty: 'medium', seed }), 42);
    expectDeterministic(() => generateSudoku({ difficulty: 'hard', seed: 'my-book/puzzle-7' }), 0);
  });

  it('gives different puzzles for different seeds', () => {
    const a = generateSudoku({ difficulty: 'easy', seed: 1 });
    expect(generateSudoku({ difficulty: 'easy', seed: 2 }).puzzle).not.toEqual(a.puzzle);
    expect(generateSudoku({ difficulty: 'easy', seed: '1' }).puzzle).not.toEqual(a.puzzle);
  });

  it('returns the seed, resolved settings and output version', () => {
    const result = generateSudoku({ difficulty: 'easy', seed: 'abc' });
    expect(result.seed).toBe('abc');
    expect(result.settings).toEqual({ difficulty: 'easy', symmetry: 'rotational', maxAttempts: 5000 });
    expect(result.outputVersion).toBe(SUDOKU_OUTPUT_VERSION);
    expect(SUDOKU_OUTPUT_VERSION).toBe(1);
  });

  it('regenerates the same puzzle from the returned seed and settings', () => {
    const first = generateSudoku({ difficulty: 'hard', seed: 'regen', symmetry: 'none' });
    expect(generateSudoku({ ...first.settings, seed: first.seed })).toEqual(first);
  });

  it('makes valid puzzles without symmetry', () => {
    let asymmetric = 0;
    forEachSeed(30, (seed) => {
      const options = { difficulty: DIFFICULTIES[seed % 4], seed, symmetry: 'none' as const };
      const result = generateSudoku(options);
      expectValidPuzzle(result, options);
      if (!isSymmetric(result.puzzle)) asymmetric++;
    });
    expect(asymmetric).toBeGreaterThan(25);
  });

  it('gives easy puzzles more givens than expert ones', () => {
    const clues = (difficulty: SudokuDifficulty) => {
      let total = 0;
      forEachSeed(10, (seed) => {
        total += generateSudoku({ difficulty, seed }).rating.clueCount;
      });
      return total / 10;
    };
    expect(clues('easy')).toBeGreaterThan(clues('expert') + 5);
  });

  it('spreads easy clue counts over 34–40, and fewer clues score higher', () => {
    expect(EASY_CLUE_RANGE).toEqual({ min: 34, max: 40 });
    expect(MIN_CLUES.easy).toBe(EASY_CLUE_RANGE.min);
    const byClues = new Map<number, number[]>();
    forEachSeed(150, (seed) => {
      const { clueCount, score } = generateSudoku({ difficulty: 'easy', seed }).rating;
      expect(clueCount).toBeGreaterThanOrEqual(34);
      expect(clueCount).toBeLessThanOrEqual(40);
      byClues.set(clueCount, [...(byClues.get(clueCount) ?? []), score]);
    });
    expect(byClues.size, 'distinct clue counts').toBeGreaterThanOrEqual(5);
    const meanScore = (keep: (clues: number) => boolean) => {
      const scores = [...byClues].filter(([c]) => keep(c)).flatMap(([, s]) => s);
      return scores.reduce((a, b) => a + b, 0) / scores.length;
    };
    expect(meanScore((c) => c <= 36)).toBeGreaterThan(meanScore((c) => c >= 39) + 3);
  });

  describe('validation', () => {
    it('rejects an unknown difficulty or symmetry', () => {
      // @ts-expect-error: testing a bad value from untyped callers
      expect(() => generateSudoku({ difficulty: 'insane', seed: 1 })).toThrow(/"insane"/);
      // @ts-expect-error: testing a bad value from untyped callers
      expect(() => generateSudoku({ difficulty: 'easy', seed: 1, symmetry: 'mirror' })).toThrow(
        /"mirror"/,
      );
    });

    it('rejects a bad maxAttempts', () => {
      expect(() => generateSudoku({ difficulty: 'easy', seed: 1, maxAttempts: 0 })).toThrow(
        /maxAttempts/,
      );
    });

    it('throws a clear error when the attempt cap is hit', () => {
      let message = '';
      for (let seed = 1; seed <= 50 && !message; seed++) {
        try {
          generateSudoku({ difficulty: 'expert', seed, maxAttempts: 1 });
        } catch (err) {
          message = (err as Error).message;
        }
      }
      expect(message).toMatch(/^Could not make an expert sudoku in 1 attempt/);
      expect(message).toMatch(/another seed/);
    });
  });
});
