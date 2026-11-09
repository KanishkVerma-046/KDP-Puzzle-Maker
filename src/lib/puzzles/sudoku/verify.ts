import { SMALL_SUDOKU_LEVELS, SUDOKU_BOXES, SUDOKU_GRID_SIZES } from './bands';
import { deckGrid } from './deck';
import { MIN_CLUES, withinSmallLevel } from './generate';
import { geometry } from './geometry';
import { assertGrid } from './grid';
import { rate } from './rate';
import { search } from './solver';
import type { SudokuGridSize, SudokuResult } from './types';

export interface SudokuVerification {
  ok: boolean;
  problems: string[];
}

/**
 * Checks a finished puzzle of any size (`settings.size`, 9 when left out): the solution is
 * a valid full grid, every given matches it, the puzzle has exactly one solution, re-rating
 * gives the stored rating, the rating matches the requested difficulty and clue floor (a
 * small grid: its level's clue range and score bound, singles only), the solution is its
 * deck place's grid when it came from a deck, and the givens are 180° symmetric when that
 * was requested. Never throws; reports problems instead.
 */
export function verifySudoku(result: SudokuResult): SudokuVerification {
  const problems: string[] = [];
  const { puzzle, solution, rating, settings } = result;
  const size: SudokuGridSize = settings.size ?? 9;
  if (!SUDOKU_GRID_SIZES.includes(size)) return { ok: false, problems: [`Unknown sudoku size ${String(size)}.`] };
  const geom = geometry(SUDOKU_BOXES[size]);

  for (const [name, grid] of [['Puzzle', puzzle], ['Solution', solution]] as const) {
    try {
      assertGrid(grid, geom, name);
    } catch (err) {
      problems.push((err as Error).message);
    }
  }
  if (problems.length > 0) return { ok: false, problems };

  const unitNames = ['row', 'column', 'box'];
  geom.units.forEach((unit, u) => {
    const digits = new Set(unit.map((i) => solution[i]));
    if (digits.has(0) || digits.size !== geom.n) {
      problems.push(
        `Solution ${unitNames[Math.floor(u / geom.n)]} ${u % geom.n} is not the digits 1–${geom.n} once each.`,
      );
    }
  });
  puzzle.forEach((v, i) => {
    if (v !== 0 && v !== solution[i]) {
      problems.push(`Given ${v} at cell ${i} does not match the solution (${solution[i]}).`);
    }
  });

  const count = search(puzzle, geom, 2).count;
  if (count === 0) problems.push('The puzzle has no solution.');
  if (count > 1) problems.push('The puzzle has more than one solution.');

  const fresh = rate(puzzle, geom);
  if (!fresh) {
    problems.push(
      size === 9
        ? 'The puzzle cannot be solved by logic alone with the built-in techniques.'
        : `The puzzle cannot be solved with singles alone, as ${size} × ${size} sudoku must be.`,
    );
  } else {
    if (JSON.stringify(fresh) !== JSON.stringify(rating)) {
      problems.push('The stored rating differs from a fresh rating of the puzzle.');
    }
    if (fresh.difficulty !== settings.difficulty) {
      problems.push(`The puzzle rates ${fresh.difficulty}, but ${settings.difficulty} was requested.`);
    }
    if (size === 9) {
      if (fresh.clueCount < MIN_CLUES[settings.difficulty]) {
        problems.push(
          `The puzzle has ${fresh.clueCount} givens; ${settings.difficulty} needs at least ` +
            `${MIN_CLUES[settings.difficulty]}.`,
        );
      }
    } else if (fresh.difficulty === settings.difficulty && !withinSmallLevel(size, settings.difficulty, fresh)) {
      const rule = SMALL_SUDOKU_LEVELS[size][settings.difficulty as 'easy' | 'medium'];
      problems.push(
        `The puzzle has ${fresh.clueCount} givens and scores ${fresh.score}; ${size} × ${size} ${settings.difficulty} ` +
          `needs ${rule.minClues}–${rule.maxClues} givens.`,
      );
    }
  }

  if (settings.deck !== undefined) {
    if (size !== 4) problems.push('Only 4 × 4 sudoku comes from a deck.');
    else if (deckGrid(settings.deck).some((v, i) => v !== solution[i])) {
      problems.push(`The solution is not the grid at deck place ${settings.deck.index}.`);
    }
  }

  if (settings.symmetry === 'rotational') {
    const last = geom.cellCount - 1;
    const broken = puzzle.findIndex((v, i) => (v === 0) !== (puzzle[last - i] === 0));
    if (broken !== -1) {
      problems.push(`Givens are not 180° symmetric: cell ${broken} and cell ${last - broken} differ.`);
    }
  }

  return { ok: problems.length === 0, problems };
}
