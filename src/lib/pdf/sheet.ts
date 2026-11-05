import { layoutHeading, puzzleHeading, type DoesntFit, type HeadingLayout, type HeadingStyle, type PuzzleMode } from './layout';
import type { Box } from './page';
import { thumbnailBoxes } from './thumbnail';

/*
 * Multi-up sheets: 2, 4 or 6 puzzles of one kind on a page (classroom sheets), shared by
 * sudoku and maze printables. The page gets one heading (title · difficulty) and the
 * puzzles go in equal cells below it, each under a "Puzzle N" label. The answer page
 * mirrors the puzzle page: the same cells and the same puzzle layouts, drawn in answer
 * mode, so a solution sits exactly where its puzzle was. Answer thumbnails are for the
 * book builder's solutions section (thumbnail.ts). One puzzle per page is each kind's
 * ordinary page, with its full-size answer page.
 */

export const SHEET_COUNTS = [1, 2, 4, 6] as const;
export type SheetCount = (typeof SHEET_COUNTS)[number];

export const isSheetCount = (n: number): n is SheetCount => (SHEET_COUNTS as readonly number[]).includes(n);

/** Printable sets may also put three on a sheet (a sampler: two over one); the makers offer SHEET_COUNTS. */
export const PRINTABLE_SHEET_COUNTS = [1, 2, 3, 4, 6] as const;
export type PrintableSheetCount = (typeof PRINTABLE_SHEET_COUNTS)[number];

/** Gap between full-size puzzles on a sheet, in points. */
export const SHEET_GAP = { standard: 18, largePrint: 24 } as const;

/** The label over puzzle `index` (0-based) on a sheet, the same on its answer page. */
export const sheetPuzzleLabel = (index: number): string => `Puzzle ${index + 1}`;

export interface SheetCellsOptions {
  count: number;
  largePrint: boolean;
  title?: string;
  /** "Hard": after the page heading ("Sudoku · Hard"). */
  label?: string;
  heading: HeadingStyle;
  /** Height kept above each puzzle for its label line. */
  labelRoom: number;
  /** Columns of cells; by default as many as give the largest square cells (thumbnailBoxes). */
  columns?: number;
}

export interface SheetCells {
  ok: true;
  /** The page heading of each page; null when there's no text. */
  headings: Record<PuzzleMode, HeadingLayout | null>;
  /** The room below both headings, where the puzzles go. */
  area: Box;
  /** One cell per puzzle, in reading order. */
  cells: Box[];
}

/**
 * `count` equal cells for full-size puzzles in `area`, in reading order, with the sheet
 * gap: the cells below a sheet's heading, and the book builder's multi-up puzzle pages.
 */
export function sheetGrid(area: Box, { count, largePrint, labelRoom, columns }: { count: number; largePrint: boolean; labelRoom: number; columns?: number }): Box[] {
  const gap = largePrint ? SHEET_GAP.largePrint : SHEET_GAP.standard;
  if (count === 3 && columns === undefined) {
    // Three (a printable sampler, T20): two over one, the 2 × 2 cells with the last one centred.
    const [a, b, c] = thumbnailBoxes(area, 4, { largePrint, gap, labelRoom });
    return [a!, b!, { ...c!, x: area.x + (area.width - c!.width) / 2 }];
  }
  return thumbnailBoxes(area, count, { largePrint, gap, labelRoom, ...(columns !== undefined && { columns }) });
}

/**
 * The heading of each page and the cells for `count` puzzles in `box`, or why the heading
 * doesn't fit. Both pages share the cells: they start below the lower of the two headings.
 */
export function sheetCells(box: Box, { count, largePrint, title, label, heading, labelRoom, columns }: SheetCellsOptions): SheetCells | DoesntFit {
  const head = (mode: PuzzleMode) => layoutHeading(puzzleHeading({ mode, ...(title && { title }), ...(label && { label }) }), box, heading);
  const puzzle = head('puzzle');
  if (!puzzle.ok) return puzzle;
  const answer = head('answer');
  if (!answer.ok) return answer;
  const area = { x: box.x, y: box.y, width: box.width, height: Math.min(puzzle.top, answer.top) - box.y };
  const cells = sheetGrid(area, { count, largePrint, labelRoom, ...(columns !== undefined && { columns }) });
  return { ok: true, headings: { puzzle: puzzle.heading, answer: answer.heading }, area, cells };
}
