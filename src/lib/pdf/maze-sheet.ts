import type { MazeResult, MazeSide } from '@lib/puzzles';
import type { DoesntFit, HeadingLayout, PuzzleMode } from './layout';
import { fitMaze, MAZE_STYLES, mazeSpec, renderMaze, type MazeLayout, type MazeSpec } from './maze';
import type { Box, DrawSurface } from './surface';
import { isSheetCount, SHEET_COUNTS, sheetCells, type SheetCount } from './sheet';

/*
 * A maze sheet: 1, 2, 4 or 6 mazes of one size on a page (classroom and activity sheets),
 * with its answer page. One maze is the ordinary maze page. Several use the shared sheet
 * layout (sheet.ts) in two columns: one heading for the page (title · difficulty), then
 * each maze laid out by fitMaze under a small "Puzzle 3" label, with its Start and Finish markers inside
 * its cell; the answer page mirrors it, the same mazes in the same places with the grey
 * solution path drawn in.
 */

export interface MazeSheetOptions {
  count: SheetCount;
  mode: PuzzleMode;
  /** Columns, rows and endpoints: the same for every maze on the sheet. */
  spec: Omit<MazeSpec, 'exitSide'>;
  /** Each maze's exit side once the mazes exist; places them. Without it there are no positions (a fit check). */
  exitSides?: readonly MazeSide[];
  /** Smallest printed cell, in inches: 0.4 for kids' mazes, 0.15 for adults'. */
  minCellSizeIn: number;
  largePrint?: boolean;
  title?: string;
  /** "Easy": after the page heading ("Maze · Easy"). */
  difficultyLabel?: string;
  /**
   * Number the mazes from here (printable packs, T22): one maze gets a numbered heading
   * ("Puzzle 3: Maze · Easy"), a sheet's labels run on from it. Default: one maze has no
   * number and a sheet's labels start at 1.
   */
  firstNumber?: number;
}

export interface MazeSheetLayout {
  /** The page heading; null for one maze (its own heading is in its layout) or no text. */
  heading: HeadingLayout | null;
  /** One layout per maze, in reading order. */
  puzzles: MazeLayout[];
}

/** The sheet, or why it doesn't fit; either way the largest cols × rows each maze can have. */
export type MazeSheetFit = ({ ok: true; layout: MazeSheetLayout } | DoesntFit) & { largest: { cols: number; rows: number } | null };

/**
 * Fit check for a maze sheet page in `box`: the heading and every maze's layout, or why it
 * doesn't fit, and the largest maze per cell. Needs no fonts or mazes (pass `exitSides`
 * to place real mazes), so the UI can offer only sizes and counts that fit.
 */
export function fitMazeSheet(
  box: Box,
  { count, mode, spec, exitSides, minCellSizeIn, largePrint = false, title, difficultyLabel, firstNumber }: MazeSheetOptions,
): MazeSheetFit {
  const side = (i: number) => (exitSides?.[i] ? { exitSide: exitSides[i] } : {});
  if (count === 1) {
    const fit = fitMaze(box, {
      ...spec,
      ...side(0),
      mode,
      minCellSizeIn,
      largePrint,
      ...(title && { title }),
      ...(difficultyLabel && { difficultyLabel }),
      ...(firstNumber !== undefined && { puzzleNumber: firstNumber }),
    });
    return fit.ok ? { ok: true, layout: { heading: null, puzzles: [fit.layout] }, largest: fit.largest } : fit;
  }
  const style = largePrint ? MAZE_STYLES.largePrint : MAZE_STYLES.standard;
  const sheet = sheetCells(box, {
    count,
    largePrint,
    ...(title && { title }),
    ...(difficultyLabel && { label: difficultyLabel }),
    heading: { font: style.fonts.heading, ...style.heading },
    labelRoom: 2 * style.label.size,
    // Two columns: tall cells suit portrait mazes (presets keep rows ≥ cols). For 2 per page the
    // square-cell choice would stack two wide cells (a kids' maze on Letter: 18 × 6, not 9 × 19).
    columns: 2,
  });
  if (!sheet.ok) return { ...sheet, largest: null };
  const puzzles: MazeLayout[] = [];
  let largest: MazeSheetFit['largest'] = null;
  for (const [i, cell] of sheet.cells.entries()) {
    // Laid out as the puzzle page ("Puzzle N" label) on both pages: the answer page mirrors it.
    // Compact: each maze is centred in its cell, so the block is centred below the heading.
    const fit = fitMaze(cell, { ...spec, ...side(i), mode: 'puzzle', minCellSizeIn, largePrint, puzzleNumber: (firstNumber ?? 1) + i, compact: true });
    if (i === 0) largest = fit.largest;
    if (!fit.ok) return fit;
    puzzles.push(fit.layout);
  }
  return { ok: true, layout: { heading: sheet.headings[mode], puzzles }, largest };
}

/**
 * Draws a maze sheet into `box`: one page of `results` (1, 2, 4 or 6 mazes of one size) in
 * puzzle or answer mode. Returns fitMazeSheet's answer; draws nothing when it doesn't fit.
 */
export function drawMazeSheet(
  page: DrawSurface,
  box: Box,
  results: readonly MazeResult[],
  options: Omit<MazeSheetOptions, 'count' | 'spec' | 'exitSides'>,
): MazeSheetFit {
  const count = results.length;
  if (!isSheetCount(count)) throw new Error(`A maze sheet holds ${SHEET_COUNTS.join(', ')} mazes, not ${count}.`);
  const { cols, rows, endpoints, cellStyle } = mazeSpec(results[0]!);
  if (results.some((m) => m.cols !== cols || m.rows !== rows || m.settings.endpoints !== endpoints || m.settings.cellStyle !== cellStyle)) {
    throw new Error('The mazes on a sheet must share one size and endpoints.');
  }
  const fit = fitMazeSheet(box, { ...options, count, spec: { cols, rows, endpoints, ...(cellStyle && { cellStyle }) }, exitSides: results.map((m) => m.openings[1].side) });
  if (!fit.ok) return fit;
  const { heading, puzzles } = fit.layout;
  if (heading) page.text(heading.text, { x: heading.x, y: heading.baseline, font: heading.font, size: heading.size });
  puzzles.forEach((layout, i) => renderMaze(page, layout, results[i]!, options.mode));
  return fit;
}
