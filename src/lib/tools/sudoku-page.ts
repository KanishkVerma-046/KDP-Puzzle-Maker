import {
  ANSWER_SHADE,
  centredBaseline,
  creditDefault,
  fitSudokuSheet,
  gridSizeOf,
  printableLayout,
  SHADES,
  type PdfFontId,
  type PrintablePageSize,
  PRINTABLE_SHEET_COUNTS,
  type PrintableSheetCount,
  type PuzzleMode,
  type SudokuGrids,
  type SudokuLayout,
  type SudokuSheetLabels,
} from '@lib/pdf/fit';
import { printedTitle } from '@lib/printable-text';
import type { SudokuDifficulty, SudokuGridSize } from '@lib/puzzles';
import { SUDOKU_BOXES } from '@lib/puzzles/sudoku/bands';
import { sheetLevelLabel } from './sudoku';

/*
 * A sudoku printable page (one puzzle or a sheet of up to 6) as plain drawing data for the
 * web preview: the same layout the PDF writer draws (printableLayout + fitSudokuSheet), in
 * SVG coordinates (points, y down). The preview SVG renders this, so it shows the PDF's
 * page: same digits in the same cells, same lines.
 */

export interface SudokuText {
  text: string;
  /** Left end of the baseline, or its centre when `anchor` is 'middle'. */
  x: number;
  y: number;
  size: number;
  font: PdfFontId;
  anchor: 'start' | 'middle';
  /** The PDF's fill: black, or the answer grey for filled-in digits. */
  shade: number;
  role: 'heading' | 'label' | 'given' | 'answer' | 'credit';
}

export interface SudokuLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
}

export interface SudokuPage {
  width: number;
  height: number;
  /** Cell and box lines, thin first, butt-capped. */
  lines: SudokuLine[];
  /** Each grid's frame, centred on its cells' edge, drawn over the line ends. */
  frames: { x: number; y: number; width: number; height: number; strokeWidth: number }[];
  texts: SudokuText[];
}

export interface SudokuPageOptions {
  pageSize: PrintablePageSize;
  largePrint: boolean;
  title: string;
  credit: boolean | null;
  mode: PuzzleMode;
  /**
   * What the labels say (printable packs and blank grids, T20). Without it the maker's
   * sheet: the first puzzle's level after the heading, puzzles numbered from 1.
   */
  labels?: SudokuSheetLabels;
}

/** A puzzle to draw: the grids, and (from the maker) the settings that name its level and size. */
export type SudokuPagePuzzle = SudokuGrids & { settings?: { difficulty: SudokuDifficulty; size?: SudokuGridSize } };

const round = (n: number) => Math.round(n * 1000) / 1000;

/** The page the PDF draws for these puzzles (page 1 puzzles, page 2 answers), or why it doesn't fit. */
export function sudokuPage(
  results: readonly SudokuPagePuzzle[],
  { pageSize, largePrint, title, credit, mode, labels }: SudokuPageOptions,
): { ok: true; page: SudokuPage } | { ok: false; error: string } {
  const count = results.length;
  if (!(PRINTABLE_SHEET_COUNTS as readonly number[]).includes(count)) {
    return { ok: false, error: `A sheet holds ${PRINTABLE_SHEET_COUNTS.join(', ')} puzzles, not ${count}.` };
  }
  const printable = printableLayout(pageSize, { page: mode === 'answer' ? 2 : 1, credit: credit ?? creditDefault(pageSize), largePrint });
  const size = gridSizeOf(results[0]!);
  if (results.some((r) => gridSizeOf(r) !== size)) return { ok: false, error: 'The puzzles on one sheet must share a grid size.' };
  const level = results[0]!.settings?.difficulty;
  const shownTitle = printedTitle(title, largePrint);
  const sheet = labels ?? (level ? { difficultyLabel: sheetLevelLabel(level, size) } : {});
  const fit = fitSudokuSheet(printable.box, { count: count as PrintableSheetCount, mode, largePrint, size, ...sheet, ...(shownTitle && { title: shownTitle }) });
  if (!fit.ok) return { ok: false, error: fit.error };
  const { height } = printable.size;
  const flip = (y: number) => round(height - y);
  const page: SudokuPage = { width: printable.size.width, height, lines: [], frames: [], texts: [] };

  const { heading, puzzles } = fit.layout;
  if (heading) page.texts.push({ text: heading.text, x: round(heading.x), y: flip(heading.baseline), size: heading.size, font: heading.font, anchor: 'start', shade: SHADES.black, role: 'heading' });
  puzzles.forEach((layout, i) => drawPuzzle(page, layout, results[i]!, mode, flip, count === 1));
  if (printable.credit) {
    const cr = printable.credit;
    page.texts.push({ text: cr.text, x: round(cr.x), y: flip(cr.baseline), size: cr.size, font: cr.font, anchor: 'start', shade: SHADES.black, role: 'credit' });
  }
  return { ok: true, page };
}

/** One puzzle, in the order renderSudoku draws it: heading, digits, thin lines, box lines, frame. */
function drawPuzzle(page: SudokuPage, layout: SudokuLayout, result: SudokuGrids, mode: PuzzleMode, flip: (y: number) => number, single: boolean) {
  const { style, heading, grid, cell, digitSize, size: N } = layout;
  const { boxRows, boxCols } = SUDOKU_BOXES[N];
  if (heading) {
    page.texts.push({ text: heading.text, x: round(heading.x), y: flip(heading.baseline), size: heading.size, font: heading.font, anchor: 'start', shade: SHADES.black, role: single ? 'heading' : 'label' });
  }
  for (let i = 0; i < N * N; i++) {
    const given = result.puzzle[i]!;
    const digit = given || (mode === 'answer' ? result.solution[i]! : 0);
    if (!digit) continue;
    const font = !given ? style.fonts.answers : mode === 'answer' ? style.fonts.answerGivens : style.fonts.givens;
    const cx = grid.x + ((i % N) + 0.5) * cell;
    const cy = grid.y + grid.height - (Math.floor(i / N) + 0.5) * cell;
    page.texts.push({ text: String(digit), x: round(cx), y: flip(centredBaseline(font, digitSize, cy)), size: digitSize, font, anchor: 'middle', shade: given ? SHADES.black : ANSWER_SHADE, role: given ? 'given' : 'answer' });
  }
  const top = grid.y + grid.height;
  for (const thick of [false, true]) {
    const width = thick ? style.thickLine : style.thinLine;
    for (let k = 1; k < N; k++) {
      if ((k % boxCols === 0) === thick) {
        const x = round(grid.x + k * cell);
        page.lines.push({ x1: x, y1: flip(grid.y), x2: x, y2: flip(top), width });
      }
      if ((k % boxRows === 0) === thick) {
        const y = flip(top - k * cell);
        page.lines.push({ x1: round(grid.x), y1: y, x2: round(grid.x + grid.width), y2: y, width });
      }
    }
  }
  page.frames.push({ x: round(grid.x), y: flip(top), width: round(grid.width), height: round(grid.height), strokeWidth: style.thickLine });
}
