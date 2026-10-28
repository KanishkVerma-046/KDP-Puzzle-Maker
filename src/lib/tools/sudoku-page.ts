import {
  ANSWER_SHADE,
  centredBaseline,
  creditDefault,
  fitSudokuSheet,
  printableLayout,
  SHADES,
  type PdfFontId,
  type PrintablePageSize,
  type PuzzleMode,
  type SudokuLayout,
} from '@lib/pdf/fit';
import type { SudokuResult } from '@lib/puzzles';
import { levelLabel } from './sudoku';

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
}

const round = (n: number) => Math.round(n * 1000) / 1000;
const N = 9;
const BOX = 3;

/** The page the PDF draws for these puzzles (page 1 puzzles, page 2 answers), or why it doesn't fit. */
export function sudokuPage(
  results: readonly SudokuResult[],
  { pageSize, largePrint, title, credit, mode }: SudokuPageOptions,
): { ok: true; page: SudokuPage } | { ok: false; error: string } {
  const count = results.length;
  if (count !== 1 && count !== 2 && count !== 4 && count !== 6) return { ok: false, error: `A sheet holds 1, 2, 4 or 6 puzzles, not ${count}.` };
  const printable = printableLayout(pageSize, { page: mode === 'answer' ? 2 : 1, credit: credit ?? creditDefault(pageSize), largePrint });
  const difficultyLabel = levelLabel(results[0]!.settings.difficulty);
  const fit = fitSudokuSheet(printable.box, { count, mode, largePrint, difficultyLabel, ...(title && { title }) });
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
function drawPuzzle(page: SudokuPage, layout: SudokuLayout, result: SudokuResult, mode: PuzzleMode, flip: (y: number) => number, single: boolean) {
  const { style, heading, grid, cell, digitSize } = layout;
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
      if ((k % BOX === 0) !== thick) continue;
      const x = round(grid.x + k * cell);
      const y = flip(top - k * cell);
      page.lines.push({ x1: x, y1: flip(grid.y), x2: x, y2: flip(top), width });
      page.lines.push({ x1: round(grid.x), y1: y, x2: round(grid.x + grid.width), y2: y, width });
    }
  }
  page.frames.push({ x: round(grid.x), y: flip(top), width: round(grid.width), height: round(grid.height), strokeWidth: style.thickLine });
}
