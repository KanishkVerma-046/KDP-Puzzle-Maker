import type { SudokuResult } from '@lib/puzzles';
import type { DoesntFit, HeadingLayout, PuzzleMode } from './layout';
import type { Box, PdfPage } from './page';
import { centreSheet, isSheetCount, SHEET_COUNTS, sheetCells, type SheetCount } from './sheet';
import { fitSudoku, renderSudoku, SUDOKU_STYLES, type SudokuLayout } from './sudoku';

/*
 * A sudoku sheet: 1, 2, 4 or 6 puzzles on one page (classroom sheets), with its answer
 * page. One puzzle is the ordinary sudoku page. Several use the shared sheet layout
 * (sheet.ts): one heading for the page (title · difficulty), then each puzzle laid out
 * by fitSudoku under a small "Puzzle 3" label; the answer page mirrors it, the same grids
 * in the same places with the solutions filled in.
 */

export const SUDOKU_SHEET_COUNTS = SHEET_COUNTS;
export type SudokuSheetCount = SheetCount;
export const isSudokuSheetCount = isSheetCount;

export interface SudokuSheetOptions {
  count: SudokuSheetCount;
  mode: PuzzleMode;
  largePrint?: boolean;
  title?: string;
  /** "Hard": after the page heading ("Sudoku · Hard"). */
  difficultyLabel?: string;
}

export interface SudokuSheetLayout {
  /** The page heading; null for one puzzle (its own heading is in its layout) or no text. */
  heading: HeadingLayout | null;
  /** One layout per puzzle, in reading order. */
  puzzles: SudokuLayout[];
}

export type SudokuSheetFit = { ok: true; layout: SudokuSheetLayout } | DoesntFit;

/** Moves a layout down by `dy` points. */
function lower(layout: SudokuLayout, dy: number): SudokuLayout {
  return {
    ...layout,
    heading: layout.heading && { ...layout.heading, baseline: layout.heading.baseline - dy },
    grid: { ...layout.grid, y: layout.grid.y - dy },
  };
}

/**
 * Fit check for a sudoku sheet page in `box`: the heading and every puzzle's layout, or why
 * it doesn't fit. Needs no fonts or puzzles, so the UI can offer only counts that fit.
 */
export function fitSudokuSheet(box: Box, { count, mode, largePrint = false, title, difficultyLabel }: SudokuSheetOptions): SudokuSheetFit {
  if (count === 1) {
    const fit = fitSudoku(box, { mode, largePrint, ...(title && { title }), ...(difficultyLabel && { difficultyLabel }) });
    return fit.ok ? { ok: true, layout: { heading: null, puzzles: [fit.layout] } } : fit;
  }
  const style = largePrint ? SUDOKU_STYLES.largePrint : SUDOKU_STYLES.standard;
  const sheet = sheetCells(box, {
    count,
    largePrint,
    ...(title && { title }),
    ...(difficultyLabel && { label: difficultyLabel }),
    heading: { font: style.fonts.heading, ...style.heading },
    labelRoom: 2 * style.label.size,
  });
  if (!sheet.ok) return sheet;
  const puzzles: SudokuLayout[] = [];
  for (const [i, cell] of sheet.cells.entries()) {
    // Laid out as the puzzle page ("Puzzle N" label) on both pages: the answer page mirrors it.
    const fit = fitSudoku(cell, { mode: 'puzzle', largePrint, puzzleNumber: i + 1, compact: true });
    if (!fit.ok) return fit;
    puzzles.push(fit.layout);
  }
  const placed = centreSheet(sheet.area, puzzles, (p) => p.grid.y - p.style.thickLine / 2, lower);
  return { ok: true, layout: { heading: sheet.headings[mode], puzzles: placed } };
}

/**
 * Draws a sudoku sheet into `box`: one page of `results` (1, 2, 4 or 6 puzzles) in puzzle
 * or answer mode. Returns fitSudokuSheet's answer; draws nothing when it doesn't fit.
 */
export function drawSudokuSheet(page: PdfPage, box: Box, results: readonly SudokuResult[], options: Omit<SudokuSheetOptions, 'count'>): SudokuSheetFit {
  const count = results.length;
  if (!isSudokuSheetCount(count)) throw new Error(`A sudoku sheet holds ${SUDOKU_SHEET_COUNTS.join(', ')} puzzles, not ${count}.`);
  const fit = fitSudokuSheet(box, { ...options, count });
  if (!fit.ok) return fit;
  const { heading, puzzles } = fit.layout;
  if (heading) page.text(heading.text, { x: heading.x, y: heading.baseline, font: heading.font, size: heading.size });
  puzzles.forEach((layout, i) => renderSudoku(page, layout, results[i]!, options.mode));
  return fit;
}
