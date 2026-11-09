import { DIFFICULTIES, SMALL_SUDOKU_LEVELS } from './bands';
import { geometry, SUDOKU_9X9, type Geometry, type SudokuSize } from './geometry';
import { assertGrid } from './grid';
import {
  createState,
  onlyOnce,
  TECHNIQUES,
  type CandidateState,
  type TechniqueInfo,
} from './techniques';
import type { SmallSudokuSize, SudokuDifficulty, SudokuRating, Technique } from './types';

export { DIFFICULTIES };

/**
 * Score added to a step when few single moves were open: 3 with none (a harder
 * technique was needed), 2 with one, 1 with two, 0 with three or more. Puzzles with the
 * same steps then still sort by how often the solver had only one way forward.
 */
const SCARCITY_CAP = 3;

const bandIndex = (band: SudokuDifficulty) => DIFFICULTIES.indexOf(band);

/**
 * Solves like a person: at every step it takes the easiest technique that makes
 * progress, using only `allowed`. `onStep` gets each step and the number of single
 * moves that were open just before it. Returns false if those techniques cannot finish
 * the grid (it would need guessing or a harder technique) or if givens conflict. A
 * finished solve proves the solution is unique.
 */
function solveLogically(
  puzzle: readonly number[],
  geom: Geometry,
  allowed: readonly TechniqueInfo[],
  onStep?: (step: TechniqueInfo, openSingles: number) => void,
): boolean {
  const state = createState(puzzle, geom);
  if (!state) return false;
  while (state.empty > 0) {
    const open = onStep ? openSingles(state) : 0;
    const step = allowed.find((t) => t.apply(state));
    if (!step) return false;
    onStep?.(step, open);
  }
  return true;
}

/** True if techniques up to `maxBand` solve the puzzle (the generator's ceiling check). */
export function solvableWithin(
  puzzle: readonly number[],
  geom: Geometry,
  maxBand: SudokuDifficulty,
): boolean {
  const limit = bandIndex(maxBand);
  return solveLogically(
    puzzle,
    geom,
    TECHNIQUES.filter((t) => bandIndex(t.band) <= limit),
  );
}

/** Cells that a naked or hidden single could fill right now. */
function openSingles(state: CandidateState): number {
  const { geom, cands } = state;
  const open = new Uint8Array(geom.cellCount);
  for (let i = 0; i < geom.cellCount; i++) {
    if (cands[i] !== 0 && (cands[i] & (cands[i] - 1)) === 0) open[i] = 1;
  }
  for (const unit of geom.units) {
    const single = onlyOnce(cands, unit);
    if (single === 0) continue;
    for (const i of unit) if (cands[i] & single) open[i] = 1;
  }
  return open.reduce((a, b) => a + b, 0);
}

/**
 * A small grid's level (T20b) from a singles-only solve: easy with at least easy's
 * `minClues` and at most its `maxScore`, otherwise medium.
 */
export function smallLevel(size: SmallSudokuSize, clueCount: number, score: number): SudokuDifficulty {
  const { easy } = SMALL_SUDOKU_LEVELS[size];
  return clueCount >= easy.minClues && score <= easy.maxScore ? 'easy' : 'medium';
}

/**
 * The full rating, or null if the built-in techniques cannot solve the puzzle. A 4 × 4 or
 * 6 × 6 puzzle must be solvable with singles alone (null otherwise), and its level comes
 * from its clue count and score (`smallLevel`).
 */
export function rate(puzzle: readonly number[], geom: Geometry): SudokuRating | null {
  const techniques = Object.fromEntries(TECHNIQUES.map((t) => [t.name, 0])) as Record<
    Technique,
    number
  >;
  let hardest = 0;
  let score = 0;
  const solved = solveLogically(puzzle, geom, TECHNIQUES, (step, open) => {
    techniques[step.name]++;
    score += step.weight + Math.max(0, SCARCITY_CAP - open);
    hardest = Math.max(hardest, bandIndex(step.band));
  });
  if (!solved) return null;
  const clueCount = puzzle.filter((v) => v !== 0).length;
  if (geom.n !== 9) {
    if (hardest > 0) return null;
    return { difficulty: smallLevel(geom.n as SmallSudokuSize, clueCount, score), score, clueCount, techniques };
  }
  return {
    difficulty: DIFFICULTIES[hardest],
    score,
    clueCount,
    techniques,
  };
}

/**
 * The human-style rating of a puzzle (0 = empty): difficulty is the band of the
 * hardest technique needed; score adds each step's weight plus a bonus when few single
 * moves were open, for ordering puzzles within a band. Returns null if the built-in
 * techniques cannot solve it (books never need guessing), if it has no solution, or if
 * it has more than one. Throws on malformed input.
 */
export function ratePuzzle(puzzle: readonly number[], size: SudokuSize = SUDOKU_9X9): SudokuRating | null {
  const geom = geometry(size);
  assertGrid(puzzle, geom, 'Puzzle');
  return rate(puzzle, geom);
}
