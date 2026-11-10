import type { DoesntFit, HeadingLayout, PuzzleMode } from './layout';
import type { Box, DrawSurface } from './surface';
import { isSheetCount, PRINTABLE_SHEET_COUNTS, SHEET_COUNTS, sheetCells, type PrintableSheetCount, type SheetCount } from './sheet';
import type { SudokuGridSize } from '@lib/puzzles';
import { blankSudoku, fitSudoku, gridSizeOf, renderSudoku, SUDOKU_STYLES, type SudokuGrids, type SudokuLayout } from './sudoku';

/*
 * A sudoku sheet: 1, 2, 4 or 6 puzzles on one page (classroom sheets), with its answer
 * page. One puzzle is the ordinary sudoku page. Several use the shared sheet layout
 * (sheet.ts): one heading for the page (title · difficulty), then each puzzle laid out
 * by fitSudoku under a small "Puzzle 3" label; the answer page mirrors it, the same grids
 * in the same places with the solutions filled in.
 *
 * Printable sets (T20) add: three on a sheet (a sampler), numbering that runs on across a
 * pack's sheets ("Puzzle 5" heads the second 4-up sheet), a level on each label when a sheet
 * mixes levels ("Puzzle 2 · Medium"), and blank sheets: empty grids under a title line, no
 * labels and no answer page.
 */

export const SUDOKU_SHEET_COUNTS = SHEET_COUNTS;
export type SudokuSheetCount = SheetCount;
export const isSudokuSheetCount = isSheetCount;

/** What a sheet's labels say, apart from the page and mode (a pack sets these per sheet). */
export interface SudokuSheetLabels {
  /** "Hard": after the page heading ("Sudoku · Hard"), or a single puzzle's heading. */
  difficultyLabel?: string;
  /** The first puzzle's number: 5 on a pack's second 4-up sheet. Default 1. */
  firstNumber?: number;
  /** One puzzle on the page: number it in its heading ("Puzzle 3: Sudoku · Hard"). Sheets always number their puzzles. */
  numbered?: boolean;
  /** A level after each puzzle's label ("Puzzle 2 · Medium"), for a sheet that mixes levels. */
  puzzleLabels?: readonly string[];
  /** No "Puzzle N" labels and no room for them: blank grids. */
  unlabelled?: boolean;
}

export interface SudokuSheetOptions extends SudokuSheetLabels {
  /** 1, 2, 4 or 6 (the makers), or 3 (printable samplers). */
  count: PrintableSheetCount;
  mode: PuzzleMode;
  largePrint?: boolean;
  title?: string;
  /** Grid side of every puzzle on the sheet: 9 (default), 6 or 4. */
  size?: SudokuGridSize;
}

export interface SudokuSheetLayout {
  /** The page heading; null for one puzzle (its own heading is in its layout) or no text. */
  heading: HeadingLayout | null;
  /** One layout per puzzle, in reading order. */
  puzzles: SudokuLayout[];
}

export type SudokuSheetFit = { ok: true; layout: SudokuSheetLayout } | DoesntFit;

/**
 * Fit check for a sudoku sheet page in `box`: the heading and every puzzle's layout, or why
 * it doesn't fit. Needs no fonts or puzzles, so the UI can offer only counts that fit.
 */
export function fitSudokuSheet(
  box: Box,
  { count, mode, largePrint = false, title, difficultyLabel, firstNumber = 1, numbered = false, puzzleLabels, unlabelled = false, size = 9 }: SudokuSheetOptions,
): SudokuSheetFit {
  if (count === 1) {
    const label = puzzleLabels?.[0] ?? difficultyLabel;
    const fit = fitSudoku(box, {
      mode,
      largePrint,
      size,
      ...(title && { title }),
      ...(label && { difficultyLabel: label }),
      ...(numbered && !unlabelled && { puzzleNumber: firstNumber }),
    });
    return fit.ok ? { ok: true, layout: { heading: null, puzzles: [fit.layout] } } : fit;
  }
  const style = largePrint ? SUDOKU_STYLES.largePrint : SUDOKU_STYLES.standard;
  const sheet = sheetCells(box, {
    count,
    largePrint,
    ...(title && { title }),
    ...(difficultyLabel && { label: difficultyLabel }),
    heading: { font: style.fonts.heading, ...style.heading },
    labelRoom: unlabelled ? 0 : 2 * style.label.size,
  });
  if (!sheet.ok) return sheet;
  const puzzles: SudokuLayout[] = [];
  for (const [i, cell] of sheet.cells.entries()) {
    // Laid out as the puzzle page ("Puzzle N" label) on both pages: the answer page mirrors it.
    // Compact: each puzzle is centred in its cell, so the block is centred below the heading.
    const label = puzzleLabels?.[i];
    const fit = fitSudoku(cell, {
      mode: 'puzzle',
      largePrint,
      compact: true,
      size,
      ...(!unlabelled && { puzzleNumber: firstNumber + i }),
      ...(!unlabelled && label && { difficultyLabel: label }),
    });
    if (!fit.ok) return fit;
    puzzles.push(fit.layout);
  }
  return { ok: true, layout: { heading: sheet.headings[mode], puzzles } };
}

/**
 * Draws a sudoku sheet into `box`: one page of `results` (1, 2, 3, 4 or 6 puzzles of one
 * grid size) in puzzle or answer mode. Returns fitSudokuSheet's answer; draws nothing when
 * it doesn't fit.
 */
export function drawSudokuSheet(page: DrawSurface, box: Box, results: readonly SudokuGrids[], options: Omit<SudokuSheetOptions, 'count' | 'size'>): SudokuSheetFit {
  const count = results.length;
  if (!(PRINTABLE_SHEET_COUNTS as readonly number[]).includes(count)) {
    throw new Error(`A sudoku sheet holds ${PRINTABLE_SHEET_COUNTS.join(', ')} puzzles, not ${count}.`);
  }
  const size = gridSizeOf(results[0]!);
  if (results.some((r) => gridSizeOf(r) !== size)) throw new Error('The puzzles on one sudoku sheet must share a grid size.');
  const fit = fitSudokuSheet(box, { ...options, count: count as PrintableSheetCount, size });
  if (!fit.ok) return fit;
  const { heading, puzzles } = fit.layout;
  if (heading) page.text(heading.text, { x: heading.x, y: heading.baseline, font: heading.font, size: heading.size });
  puzzles.forEach((layout, i) => renderSudoku(page, layout, results[i]!, options.mode));
  return fit;
}

/** Blank grids on a sheet: 1, 2, 4 or 6. */
export const BLANK_SUDOKU_SHEET_COUNTS = SHEET_COUNTS;

export interface BlankSudokuSheetOptions {
  count: SheetCount;
  /** The title line ("Blank sudoku grids"). */
  title: string;
  largePrint?: boolean;
  /** Grid side, default 9. */
  size?: SudokuGridSize;
}

/** Fit check for a sheet of empty grids under a title line (no labels). */
export const fitBlankSudokuSheet = (box: Box, { count, title, largePrint = false, size = 9 }: BlankSudokuSheetOptions): SudokuSheetFit =>
  fitSudokuSheet(box, { count, mode: 'puzzle', title, largePrint, unlabelled: true, size });

/** Draws `count` empty grids under the title line: thin and thick lines only, no digits. */
export function drawBlankSudokuSheet(page: DrawSurface, box: Box, options: BlankSudokuSheetOptions): SudokuSheetFit {
  const blank = blankSudoku(options.size ?? 9);
  return drawSudokuSheet(page, box, Array.from({ length: options.count }, () => blank), {
    mode: 'puzzle',
    title: options.title,
    largePrint: options.largePrint ?? false,
    unlabelled: true,
  });
}

/** One sheet of a pack: which puzzles (0-based) it holds and what its labels say. */
export interface SudokuPackSheet {
  puzzles: number[];
  labels: SudokuSheetLabels;
}

/**
 * A pack's sheets: `levels` (each puzzle's level, "Easy") in groups of `perPage`. Numbers run
 * on from sheet to sheet; a sheet of one level names it in its heading, a mixed sheet on
 * each label. One per page numbers its headings only when `numbered` (a pack, not a single puzzle).
 */
export function sudokuPackSheets(levels: readonly string[], perPage: PrintableSheetCount, { numbered }: { numbered: boolean }): SudokuPackSheet[] {
  if (levels.length === 0 || levels.length % perPage !== 0) {
    throw new Error(`A sudoku pack needs a whole number of sheets: ${levels.length} puzzles don’t fill sheets of ${perPage}.`);
  }
  return Array.from({ length: levels.length / perPage }, (_, s) => {
    const puzzles = Array.from({ length: perPage }, (_, i) => s * perPage + i);
    const group = puzzles.map((i) => levels[i]!);
    const mixed = group.some((level) => level !== group[0]);
    return {
      puzzles,
      labels: {
        firstNumber: s * perPage + 1,
        numbered: perPage === 1 ? numbered : true,
        ...(mixed ? { puzzleLabels: group } : { difficultyLabel: group[0]! }),
      },
    };
  });
}
