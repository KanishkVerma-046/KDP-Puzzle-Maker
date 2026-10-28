import type { SudokuResult } from '@lib/puzzles';
import { layoutHeading, puzzleHeading, type DoesntFit, type HeadingLayout, type PuzzleMode } from './layout';
import type { Box, PdfPage } from './page';
import { fitSudoku, fitSudokuThumbnail, renderSudoku, SUDOKU_STYLES, type SudokuLayout } from './sudoku';
import { thumbnailBoxes } from './thumbnail';

/*
 * A sudoku sheet: 1, 2, 4 or 6 puzzles on one page (classroom sheets), with its answer
 * page. One puzzle is the ordinary sudoku page. Several get one heading for the page
 * (title · difficulty), then each puzzle laid out by fitSudoku under a small "Puzzle 3"
 * label; the answer page holds the same count as answer thumbnails, labelled to match.
 * The block of puzzles is centred in the room below the heading.
 */

export const SUDOKU_SHEET_COUNTS = [1, 2, 4, 6] as const;
export type SudokuSheetCount = (typeof SUDOKU_SHEET_COUNTS)[number];

export const isSudokuSheetCount = (n: number): n is SudokuSheetCount => (SUDOKU_SHEET_COUNTS as readonly number[]).includes(n);

/** Gap between full-size puzzles on a sheet, in points. */
export const SHEET_GAP = { standard: 18, largePrint: 24 } as const;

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

/** The label over puzzle `index` (0-based) on a sheet and over its answer thumbnail. */
export const sheetPuzzleLabel = (index: number): string => `Puzzle ${index + 1}`;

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
  const head = layoutHeading(puzzleHeading({ mode, ...(title && { title }), ...(difficultyLabel && { label: difficultyLabel }) }), box, {
    font: style.fonts.heading,
    ...style.heading,
  });
  if (!head.ok) return head;
  const area = { x: box.x, y: box.y, width: box.width, height: head.top - box.y };
  const answer = mode === 'answer';
  const boxes = answer
    ? thumbnailBoxes(area, count, { largePrint })
    : thumbnailBoxes(area, count, { largePrint, gap: largePrint ? SHEET_GAP.largePrint : SHEET_GAP.standard, labelRoom: 2 * style.label.size });
  const puzzles: SudokuLayout[] = [];
  for (const [i, cell] of boxes.entries()) {
    const fit = answer
      ? fitSudokuThumbnail(cell, { label: sheetPuzzleLabel(i), largePrint })
      : fitSudoku(cell, { mode, largePrint, puzzleNumber: i + 1, compact: true });
    if (!fit.ok) return fit;
    puzzles.push(fit.layout);
  }
  // Centre the block of puzzles in the room below the heading.
  const bottom = Math.min(...puzzles.map((p) => p.grid.y - p.style.thickLine / 2));
  const dy = (bottom - area.y) / 2;
  return { ok: true, layout: { heading: head.heading, puzzles: puzzles.map((p) => lower(p, dy)) } };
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
