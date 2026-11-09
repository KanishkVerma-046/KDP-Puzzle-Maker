import { describe, expect, it } from 'vitest';
import { expectDeterministic, forEachSeed } from '../__tests__/helpers';
import { FOUR_BY_FOUR_GRID_COUNT, SMALL_SUDOKU_LEVELS, SUDOKU_BOXES, sudokuDifficultiesFor } from './bands';
import { allFourByFourGrids, deckGrid } from './deck';
import { generateSudoku } from './generate';
import { sudokuFromString, sudokuToString } from './grid';
import { ratePuzzle } from './rate';
import { countSolutions, solveSudoku } from './solver';
import type { SmallSudokuSize, SudokuDifficulty, SudokuResult } from './types';
import { verifySudoku } from './verify';

/*
 * 4 × 4 (2 × 2 boxes, digits 1–4) and 6 × 6 (2 × 3 boxes: 2 rows by 3 columns, digits 1–6)
 * kids' sudoku (T20b): easy and medium, solvable with naked and hidden singles alone.
 */

const SIZES: readonly SmallSudokuSize[] = [4, 6];
const LEVELS: readonly SudokuDifficulty[] = ['easy', 'medium'];
const SINGLES = new Set(['hiddenSingle', 'nakedSingle']);

const isSymmetric = (puzzle: readonly number[]) => puzzle.every((v, i) => (v === 0) === (puzzle[puzzle.length - 1 - i] === 0));

/** Every promise of a small puzzle, checked apart from verifySudoku too. */
function expectValidSmall(result: SudokuResult, size: SmallSudokuSize, difficulty: SudokuDifficulty) {
  const boxes = SUDOKU_BOXES[size];
  expect(verifySudoku(result)).toEqual({ ok: true, problems: [] });
  expect(result.puzzle).toHaveLength(size * size);
  expect(result.solution).toHaveLength(size * size);
  expect(countSolutions(result.puzzle, 2, boxes)).toBe(1);
  expect(solveSudoku(result.puzzle, boxes)).toEqual(result.solution);
  // Singles only: no technique beyond naked and hidden singles was needed.
  const used = Object.entries(result.rating.techniques).filter(([, n]) => n > 0).map(([t]) => t);
  expect(used.every((t) => SINGLES.has(t)), used.join(', ')).toBe(true);
  const rule = SMALL_SUDOKU_LEVELS[size][difficulty as 'easy' | 'medium'];
  expect(result.rating).toMatchObject({ difficulty });
  expect(result.rating.clueCount).toBeGreaterThanOrEqual(rule.minClues);
  expect(result.rating.clueCount).toBeLessThanOrEqual(rule.maxClues);
  if ('maxScore' in rule) expect(result.rating.score).toBeLessThanOrEqual(rule.maxScore);
  if ('minScore' in rule) expect(result.rating.score).toBeGreaterThanOrEqual(rule.minScore);
  expect(result.puzzle.every((v, i) => v === 0 || v === result.solution[i])).toBe(true);
  expect(isSymmetric(result.puzzle), 'givens are 180° symmetric').toBe(true);
}

describe('small sudoku (T20b)', () => {
  it('has the size configs: 2 × 2 boxes for 4 × 4, 2 rows by 3 columns for 6 × 6', () => {
    expect(SUDOKU_BOXES).toEqual({ 4: { boxRows: 2, boxCols: 2 }, 6: { boxRows: 2, boxCols: 3 }, 9: { boxRows: 3, boxCols: 3 } });
    expect(sudokuDifficultiesFor(9)).toEqual(['easy', 'medium', 'hard', 'expert']);
    expect(sudokuDifficultiesFor(6)).toEqual(['easy', 'medium']);
    expect(sudokuDifficultiesFor(4)).toEqual(['easy', 'medium']);
  });

  it('keeps the easy and medium clue ranges apart, with the score bounds between them', () => {
    for (const size of SIZES) {
      const { easy, medium } = SMALL_SUDOKU_LEVELS[size];
      expect(medium.maxClues, `${size}`).toBeLessThan(easy.minClues);
      expect(medium.minScore, `${size}`).toBeGreaterThan(easy.maxScore);
    }
  });

  describe.each(SIZES.flatMap((size) => LEVELS.map((level) => [size, size, level] as const)))('%i × %i grid: %s', (size, _, difficulty) => {
    it(`makes 320 valid, unique puzzles solvable with singles`, { timeout: 120_000 }, () => {
      const clues = new Map<number, number>();
      const started = performance.now();
      forEachSeed(320, (seed) => {
        const result = generateSudoku({ size, difficulty, seed });
        expectValidSmall(result, size, difficulty);
        clues.set(result.rating.clueCount, (clues.get(result.rating.clueCount) ?? 0) + 1);
      });
      const ms = (performance.now() - started) / 320;
      console.log(`sudoku ${size}×${size} ${difficulty}: ${ms.toFixed(2)} ms each, clues ${[...clues].sort((a, b) => a[0] - b[0]).map(([c, n]) => `${c}:${n}`).join(' ')}`);
      expect(ms).toBeLessThan(50);
    });

    it('makes valid puzzles without symmetry too', () => {
      forEachSeed(40, (seed) => {
        const result = generateSudoku({ size, difficulty, seed, symmetry: 'none' });
        const { ok, problems } = verifySudoku(result);
        expect(problems).toEqual([]);
        expect(ok).toBe(true);
      });
    });
  });

  it('matches the golden puzzles', () => {
    // GOLDEN VALUES. Do not edit to make a failing test pass (see generate.test.ts).
    const golden: Record<string, string> = {
      '4-easy': '2.41.1....1.14.3',
      '4-medium': '.....341412.....',
      '6-easy': '5.4.21..6.456.153..531.234.2..16.4.3',
      '6-medium': '..21..4.....3.6.5..1.6.3.....4..53..',
    };
    for (const size of SIZES) {
      for (const difficulty of LEVELS) {
        const result = generateSudoku({ size, difficulty, seed: `golden-${size}-${difficulty}` });
        expect(sudokuToString(result.puzzle, SUDOKU_BOXES[size]), `${size} ${difficulty}`).toBe(golden[`${size}-${difficulty}`]);
      }
    }
    const decked = generateSudoku({ size: 4, difficulty: 'easy', seed: 'golden-deck', deck: { seed: 'golden-deck', index: 5 } });
    expect(sudokuToString(decked.puzzle, SUDOKU_BOXES[4])).toBe('124....12....132');
  });

  it('is deterministic and regenerates from its settings', () => {
    for (const size of SIZES) {
      expectDeterministic((seed) => generateSudoku({ size, difficulty: 'medium', seed }), 7);
      const first = generateSudoku({ size, difficulty: 'easy', seed: 'regen' });
      expect(first.settings).toEqual({ size, difficulty: 'easy', symmetry: 'rotational', maxAttempts: 5000 });
      expect(generateSudoku({ ...first.settings, seed: first.seed })).toEqual(first);
    }
    const decked = generateSudoku({ size: 4, difficulty: 'medium', seed: 3, deck: { seed: 'book', index: 12 } });
    expect(decked.settings.deck).toEqual({ seed: 'book', index: 12 });
    expect(generateSudoku({ ...decked.settings, seed: decked.seed })).toEqual(decked);
  });

  it('keeps 9 × 9 settings as before: no size key', () => {
    expect(generateSudoku({ difficulty: 'easy', seed: 'abc' }).settings).toEqual({ difficulty: 'easy', symmetry: 'rotational', maxAttempts: 5000 });
    expect(generateSudoku({ size: 9, difficulty: 'easy', seed: 'abc' })).toEqual(generateSudoku({ difficulty: 'easy', seed: 'abc' }));
  });

  it('rates small puzzles: singles only, the level from the clue count and score', () => {
    const easy = generateSudoku({ size: 6, difficulty: 'easy', seed: 1 });
    expect(ratePuzzle(easy.puzzle, SUDOKU_BOXES[6])).toEqual(easy.rating);
    // A 4 × 4 that needs more than singles rates null: with only two givens it has many solutions.
    expect(ratePuzzle(sudokuFromString('1...........2...', SUDOKU_BOXES[4]), SUDOKU_BOXES[4])).toBeNull();
  });

  describe('the 4 × 4 deck', () => {
    it('holds all 288 different 4 × 4 grids', () => {
      const grids = allFourByFourGrids();
      expect(FOUR_BY_FOUR_GRID_COUNT).toBe(288);
      expect(grids).toHaveLength(288);
      expect(new Set(grids.map((g) => g.join(''))).size).toBe(288);
      for (const g of grids) expect(countSolutions(g, 2, SUDOKU_BOXES[4])).toBe(1);
    });

    it('gives 288 consecutive indexes 288 different solution grids, the same for the same seed', () => {
      const seen = new Set(Array.from({ length: 288 }, (_, index) => deckGrid({ seed: 'section', index }).join('')));
      expect(seen.size).toBe(288);
      expect(deckGrid({ seed: 'section', index: 3 })).toEqual(deckGrid({ seed: 'section', index: 3 }));
      expect(deckGrid({ seed: 'other', index: 3 })).not.toEqual(deckGrid({ seed: 'section', index: 3 }));
      // Past the end the deck starts over.
      expect(deckGrid({ seed: 'section', index: 288 })).toEqual(deckGrid({ seed: 'section', index: 0 }));
    });

    it('builds the puzzle on its deck grid', () => {
      forEachSeed(30, (seed) => {
        const deck = { seed: 'job', index: seed };
        const result = generateSudoku({ size: 4, difficulty: seed % 2 ? 'easy' : 'medium', seed, deck });
        expect(result.solution).toEqual(deckGrid(deck));
        expect(verifySudoku(result).problems).toEqual([]);
      });
    });
  });

  describe('validation', () => {
    it('rejects other sizes, levels beyond medium and decks off 4 × 4', () => {
      // @ts-expect-error: testing a bad value from untyped callers
      expect(() => generateSudoku({ size: 5, difficulty: 'easy', seed: 1 })).toThrow(/size 5.*9, 6 or 4/);
      expect(() => generateSudoku({ size: 4, difficulty: 'hard', seed: 1 })).toThrow(/4 × 4 sudoku comes in easy and medium, not "hard"/);
      expect(() => generateSudoku({ size: 6, difficulty: 'easy', seed: 1, deck: { seed: 1, index: 0 } })).toThrow(/deck.*4 × 4/);
      expect(() => generateSudoku({ difficulty: 'easy', seed: 1, deck: { seed: 1, index: 0 } })).toThrow(/deck.*4 × 4/);
      expect(() => generateSudoku({ size: 4, difficulty: 'easy', seed: 1, deck: { seed: 1, index: -1 } })).toThrow(/deck index/);
    });

    it('verifySudoku flags a wrong level, a clue count out of range and a solution off its deck', () => {
      const r = generateSudoku({ size: 4, difficulty: 'easy', seed: 9, deck: { seed: 'd', index: 0 } });
      expect(verifySudoku({ ...r, settings: { ...r.settings, difficulty: 'medium' } }).problems.join('\n')).toMatch(/rates easy, but medium/);
      expect(verifySudoku({ ...r, settings: { ...r.settings, deck: { seed: 'd', index: 1 } } }).problems.join('\n')).toMatch(/deck/);
      expect(verifySudoku({ ...r, puzzle: r.solution.slice(), rating: { ...r.rating, clueCount: 16 } }).problems.join('\n')).toMatch(/givens/);
      expect(verifySudoku({ ...r, settings: { ...r.settings, size: 6 } }).problems.join('\n')).toMatch(/36 cells/);
    });
  });
});
