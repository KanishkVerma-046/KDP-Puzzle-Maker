import { geometry, SUDOKU_9X9 } from './geometry';
import { MIN_CLUES } from './generate';
import { assertGrid } from './grid';
import { rate } from './rate';
import { search } from './solver';
import type { SudokuResult } from './types';

export interface SudokuVerification {
  ok: boolean;
  problems: string[];
}

/**
 * Checks a finished puzzle: the solution is a valid full grid, every given matches it,
 * the puzzle has exactly one solution, re-rating gives the stored rating, the rating
 * matches the requested difficulty and clue floor, and the givens are 180° symmetric
 * when that was requested. Never throws; reports problems instead.
 */
export function verifySudoku(result: SudokuResult): SudokuVerification {
  const problems: string[] = [];
  const geom = geometry(SUDOKU_9X9);
  const { puzzle, solution, rating, settings } = result;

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
    problems.push('The puzzle cannot be solved by logic alone with the built-in techniques.');
  } else {
    if (JSON.stringify(fresh) !== JSON.stringify(rating)) {
      problems.push('The stored rating differs from a fresh rating of the puzzle.');
    }
    if (fresh.difficulty !== settings.difficulty) {
      problems.push(`The puzzle rates ${fresh.difficulty}, but ${settings.difficulty} was requested.`);
    }
    if (fresh.clueCount < MIN_CLUES[settings.difficulty]) {
      problems.push(
        `The puzzle has ${fresh.clueCount} givens; ${settings.difficulty} needs at least ` +
          `${MIN_CLUES[settings.difficulty]}.`,
      );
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
