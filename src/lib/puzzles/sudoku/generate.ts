import { createRng, type Rng } from '../rng';
import { SMALL_SUDOKU_LEVELS, SUDOKU_BOXES, SUDOKU_GRID_SIZES, sudokuDifficultiesFor } from './bands';
import { deckGrid } from './deck';
import { geometry, SUDOKU_9X9, type Geometry } from './geometry';
import { DIFFICULTIES, rate, solvableWithin } from './rate';
import { digitOf, search } from './solver';
import type {
  SmallSudokuSize,
  SudokuDeck,
  SudokuDifficulty,
  SudokuGridSize,
  SudokuOptions,
  SudokuRating,
  SudokuResult,
  SudokuSettings,
  SudokuSymmetry,
} from './types';

/**
 * Bump when an algorithm change alters the output for existing settings and seeds, and
 * add a CHANGELOG.md entry. Old algorithms are not kept.
 */
export const SUDOKU_OUTPUT_VERSION = 1;

export const DEFAULT_SUDOKU_ATTEMPTS = 5000;

/**
 * Easy puzzles stop losing clues at a target drawn per attempt from this range, so
 * their clue counts (and scores) spread out and a book can run easiest to hardest.
 */
export const EASY_CLUE_RANGE: Readonly<{ min: number; max: number }> = Object.freeze({
  min: 34,
  max: 40,
});

/**
 * Fewest givens per difficulty: clue removal stops here. A secondary check on top of
 * the technique rating, so easy puzzles keep plenty of givens.
 */
export const MIN_CLUES: Readonly<Record<SudokuDifficulty, number>> = Object.freeze({
  easy: EASY_CLUE_RANGE.min,
  medium: 28,
  hard: 17,
  expert: 17,
});

const SYMMETRIES: readonly SudokuSymmetry[] = ['rotational', 'none'];

/**
 * Generates a sudoku with exactly one solution, solvable by logic alone, whose
 * human-style rating matches `difficulty`. Pure and deterministic: the same options
 * always give the same puzzle.
 *
 * Each attempt (from `fork('attempt-N')`) fills a full grid by randomized backtracking,
 * then removes clues in random order (180°-symmetric pairs by default). A removal is
 * kept only if the puzzle still has one solution and is still solvable with
 * techniques no harder than the target band, down to `MIN_CLUES` (easy: down to a clue
 * target drawn from `EASY_CLUE_RANGE`). The result is rated;
 * if its band is easier than the target, the next attempt starts. Throws after
 * `maxAttempts` attempts.
 *
 * `size` 6 or 4 (T20b) makes a kids' grid instead: easy or medium, solvable with singles
 * alone, its clue count in the level's `SMALL_SUDOKU_LEVELS` range (generateSmall). Size 9
 * (the default) runs exactly as before.
 */
export function generateSudoku(options: SudokuOptions): SudokuResult {
  const size = resolveSize(options.size);
  if (size !== 9) return generateSmall(options, size);
  if (options.deck !== undefined) throw new Error('A deck is for 4 × 4 sudoku only, not 9 × 9.');
  const settings: SudokuSettings = {
    difficulty: resolveDifficulty(options.difficulty),
    symmetry: resolveSymmetry(options.symmetry),
    maxAttempts: resolveMaxAttempts(options.maxAttempts),
  };
  const { difficulty, symmetry, maxAttempts } = settings;
  const geom = geometry(SUDOKU_9X9);
  const groups = removalGroups(geom, symmetry);
  const rng = createRng(options.seed);

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const attemptRng = rng.fork(`attempt-${attempt}`);
    const solution = fillGrid(geom, attemptRng);
    const order = attemptRng.shuffle(groups);
    const target =
      difficulty === 'easy'
        ? attemptRng.int(EASY_CLUE_RANGE.min, EASY_CLUE_RANGE.max)
        : MIN_CLUES[difficulty];
    const puzzle = removeClues(solution, geom, order, difficulty, target, MIN_CLUES[difficulty]);
    const rating = rate(puzzle, geom);
    if (rating?.difficulty === difficulty) {
      return {
        puzzle,
        solution,
        rating,
        seed: options.seed,
        settings,
        outputVersion: SUDOKU_OUTPUT_VERSION,
        attempts: attempt,
      };
    }
  }
  throw new Error(
    `Could not make ${/^[ae]/.test(difficulty) ? 'an' : 'a'} ${difficulty} sudoku in ${maxAttempts} ` +
      `attempt${maxAttempts === 1 ? '' : 's'}. Try another seed or raise maxAttempts.`,
  );
}

/** A small grid's rating is inside its level's clue range and score bound. */
export function withinSmallLevel(size: SmallSudokuSize, difficulty: SudokuDifficulty, rating: SudokuRating): boolean {
  const levels = SMALL_SUDOKU_LEVELS[size];
  const { clueCount, score } = rating;
  if (difficulty === 'easy') return clueCount >= levels.easy.minClues && clueCount <= levels.easy.maxClues && score <= levels.easy.maxScore;
  return clueCount >= levels.medium.minClues && clueCount <= levels.medium.maxClues && score >= levels.medium.minScore;
}

/**
 * A 6 × 6 or 4 × 4 sudoku (T20b). Each attempt fills a grid (or takes the deck's), draws a
 * clue target from the level's range, then removes clues while the puzzle keeps one
 * solution and singles still solve it, never below the range. Accepted when the rating's
 * level and numbers fall in the level's rule.
 */
function generateSmall(options: SudokuOptions, size: SmallSudokuSize): SudokuResult {
  const difficulty = resolveSmallDifficulty(options.difficulty, size);
  const deck = resolveDeck(options.deck, size);
  const settings: SudokuSettings = {
    size,
    difficulty,
    symmetry: resolveSymmetry(options.symmetry),
    maxAttempts: resolveMaxAttempts(options.maxAttempts),
    ...(deck && { deck }),
  };
  const { symmetry, maxAttempts } = settings;
  const geom = geometry(SUDOKU_BOXES[size]);
  const rule = SMALL_SUDOKU_LEVELS[size][difficulty as 'easy' | 'medium'];
  const groups = removalGroups(geom, symmetry);
  const fixed = deck ? deckGrid(deck) : null;
  const rng = createRng(options.seed);

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const attemptRng = rng.fork(`attempt-${attempt}`);
    const solution = fixed ? fixed.slice() : fillGrid(geom, attemptRng);
    const order = attemptRng.shuffle(groups);
    const target = attemptRng.int(rule.minClues, rule.maxClues);
    const puzzle = removeClues(solution, geom, order, 'easy', target, rule.minClues);
    const rating = rate(puzzle, geom);
    if (rating?.difficulty === difficulty && withinSmallLevel(size, difficulty, rating)) {
      return { puzzle, solution, rating, seed: options.seed, settings, outputVersion: SUDOKU_OUTPUT_VERSION, attempts: attempt };
    }
  }
  throw new Error(
    `Could not make ${difficulty === 'easy' ? 'an' : 'a'} ${difficulty} ${size} × ${size} sudoku in ${maxAttempts} ` +
      `attempt${maxAttempts === 1 ? '' : 's'}. Try another seed or raise maxAttempts.`,
  );
}

/** A random full grid: cells in reading order, digits tried in shuffled order. */
function fillGrid(geom: Geometry, rng: Rng): number[] {
  const { n, cellCount, full, rowOf, colOf, boxOf } = geom;
  const values = new Array<number>(cellCount).fill(0);
  const rows = new Array<number>(n).fill(0);
  const cols = new Array<number>(n).fill(0);
  const boxes = new Array<number>(n).fill(0);
  const fill = (i: number): boolean => {
    if (i === cellCount) return true;
    const used = rows[rowOf[i]] | cols[colOf[i]] | boxes[boxOf[i]];
    const bits: number[] = [];
    for (let m = full & ~used; m !== 0; m &= m - 1) bits.push(m & -m);
    for (const bit of rng.shuffle(bits)) {
      values[i] = digitOf(bit);
      rows[rowOf[i]] |= bit;
      cols[colOf[i]] |= bit;
      boxes[boxOf[i]] |= bit;
      if (fill(i + 1)) return true;
      rows[rowOf[i]] &= ~bit;
      cols[colOf[i]] &= ~bit;
      boxes[boxOf[i]] &= ~bit;
    }
    values[i] = 0;
    return false;
  };
  if (!fill(0)) throw new Error('Could not fill a sudoku grid.'); // unreachable for valid sizes
  return values;
}

/** Cells removed together: 180°-symmetric pairs (the centre alone), or single cells. */
function removalGroups(geom: Geometry, symmetry: SudokuSymmetry): number[][] {
  const last = geom.cellCount - 1;
  if (symmetry === 'none') return Array.from({ length: geom.cellCount }, (_, i) => [i]);
  const groups: number[][] = [];
  for (let i = 0; i <= last - i; i++) groups.push(i === last - i ? [i] : [i, last - i]);
  return groups;
}

/**
 * Empties each group in turn, keeping a removal only if the puzzle still has exactly
 * one solution and stays solvable with techniques up to the `ceiling` band. Stops once
 * the clue count is at most `targetClues`. A symmetric pair may land one below the
 * target (pairs keep the parity, so an even target can be out of reach), but never
 * below `minClues` (9 × 9: `MIN_CLUES`).
 */
function removeClues(
  solution: readonly number[],
  geom: Geometry,
  order: readonly number[][],
  ceiling: SudokuDifficulty,
  targetClues: number,
  minClues: number,
): number[] {
  const puzzle = solution.slice();
  const floor = Math.max(minClues, targetClues - 1);
  let clues = geom.cellCount;
  for (const group of order) {
    if (clues <= targetClues) break;
    if (clues - group.length < floor) continue;
    for (const i of group) puzzle[i] = 0;
    if (search(puzzle, geom, 2).count === 1 && solvableWithin(puzzle, geom, ceiling)) {
      clues -= group.length;
    } else {
      for (const i of group) puzzle[i] = solution[i];
    }
  }
  return puzzle;
}

function resolveDifficulty(difficulty: SudokuDifficulty): SudokuDifficulty {
  if (!DIFFICULTIES.includes(difficulty)) {
    throw new Error(
      `Unknown difficulty "${String(difficulty)}". Use ${DIFFICULTIES.map((d) => `"${d}"`).join(', ')}.`,
    );
  }
  return difficulty;
}

function resolveSize(size: SudokuGridSize | undefined): SudokuGridSize {
  if (size === undefined) return 9;
  if (!SUDOKU_GRID_SIZES.includes(size)) {
    throw new Error(`Unknown sudoku size ${String(size)}. Use 9, 6 or 4.`);
  }
  return size;
}

function resolveSmallDifficulty(difficulty: SudokuDifficulty, size: SmallSudokuSize): SudokuDifficulty {
  const levels = sudokuDifficultiesFor(size);
  if (!levels.includes(difficulty)) {
    throw new Error(`${size} × ${size} sudoku comes in ${levels.join(' and ')}, not "${String(difficulty)}".`);
  }
  return difficulty;
}

function resolveDeck(deck: SudokuDeck | undefined, size: SmallSudokuSize): SudokuDeck | undefined {
  if (deck === undefined) return undefined;
  if (size !== 4) throw new Error(`A deck is for 4 × 4 sudoku only, not ${size} × ${size}.`);
  if (typeof deck !== 'object' || deck === null) throw new Error('A deck must be { seed, index }.');
  if (!Number.isInteger(deck.index) || deck.index < 0) throw new Error(`A deck index must be a whole number from 0, got ${String(deck.index)}.`);
  createRng(deck.seed); // throws on a bad seed
  return { seed: deck.seed, index: deck.index };
}

function resolveSymmetry(symmetry: SudokuSymmetry | undefined): SudokuSymmetry {
  if (symmetry === undefined) return 'rotational';
  if (!SYMMETRIES.includes(symmetry)) {
    throw new Error(`Unknown symmetry "${String(symmetry)}". Use "rotational" or "none".`);
  }
  return symmetry;
}

function resolveMaxAttempts(maxAttempts: number | undefined): number {
  if (maxAttempts === undefined) return DEFAULT_SUDOKU_ATTEMPTS;
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1) {
    throw new Error(`maxAttempts must be a positive whole number, got ${maxAttempts}.`);
  }
  return maxAttempts;
}
