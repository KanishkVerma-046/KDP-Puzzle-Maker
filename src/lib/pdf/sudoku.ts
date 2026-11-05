import { withUnit } from '@lib/kdp';
import type { SudokuResult } from '@lib/puzzles';
import { fontMetrics, type PdfFontId } from './fonts';
import { ANSWER_SHADE, LARGE_PRINT_COMPACT_ANSWER_MIN_FONT_PT } from './guards';
import { centredBaseline, doesntFit, layoutHeading, lowerHeading, oneDecimal, puzzleHeading, type DoesntFit, type HeadingLayout, type PuzzleMode } from './layout';
import type { Box, PdfPage } from './page';
import { measureText } from './text';
import type { ThumbnailOptions } from './wordsearch';

/*
 * Sudoku page: heading, then the 9 × 9 grid centred below. Thin cell lines and thick box
 * lines run from frame to frame, and the thick frame is drawn last over their butt ends,
 * so every corner and crossing is closed without overlaps. Digits are tabular figures
 * centred on the cap height. Answer mode adds the solution's digits in the answer shade.
 */

const N = 9;
const BOX = 3;

export interface SudokuStyle {
  fonts: { heading: PdfFontId; givens: PdfFontId; answerGivens: PdfFontId; answers: PdfFontId };
  heading: { size: number; minSize: number };
  /** The "Puzzle 3" label over each puzzle when several share a page. */
  label: { size: number; minSize: number };
  /** Digit size as a share of the cell. */
  digitRatio: number;
  minDigitSize: number;
  maxCell: number;
  thinLine: number;
  /** Box lines and the frame. */
  thickLine: number;
}

const STANDARD: SudokuStyle = {
  fonts: { heading: 'geist-semibold', givens: 'geist-medium', answerGivens: 'geist-semibold', answers: 'geist-regular' },
  heading: { size: 18, minSize: 12 },
  label: { size: 12, minSize: 10 },
  digitRatio: 0.55,
  minDigitSize: 8,
  maxCell: 48,
  thinLine: 0.75,
  thickLine: 2,
};

const LARGE_PRINT: SudokuStyle = {
  fonts: { heading: 'atkinson-bold', givens: 'atkinson-regular', answerGivens: 'atkinson-bold', answers: 'atkinson-regular' },
  heading: { size: 24, minSize: 16 },
  label: { size: 18, minSize: 16 },
  digitRatio: 0.6,
  minDigitSize: 16,
  maxCell: 60,
  thinLine: 1,
  thickLine: 2.5,
};

export const SUDOKU_STYLES = {
  standard: STANDARD,
  largePrint: LARGE_PRINT,
  thumbnail: {
    ...STANDARD,
    fonts: { ...STANDARD.fonts, heading: 'geist-medium' },
    heading: { size: 9, minSize: 7 },
    digitRatio: 0.75,
    minDigitSize: 7,
    maxCell: 24,
    thickLine: 1.25,
  },
  thumbnailLargePrint: {
    ...LARGE_PRINT,
    heading: { size: 16, minSize: 16 },
    digitRatio: 0.7,
    maxCell: 40,
    thinLine: 0.75,
    thickLine: 1.5,
  },
  /** Large print with compact answers: digits may go down to 12 pt; the label stays at 16. */
  thumbnailLargePrintCompact: {
    ...LARGE_PRINT,
    heading: { size: 16, minSize: 16 },
    digitRatio: 0.7,
    minDigitSize: LARGE_PRINT_COMPACT_ANSWER_MIN_FONT_PT,
    maxCell: 40,
    thinLine: 0.75,
    thickLine: 1.5,
  },
} as const satisfies Record<string, SudokuStyle>;

export interface SudokuDrawOptions {
  mode: PuzzleMode;
  largePrint?: boolean;
  title?: string;
  puzzleNumber?: number;
  /** Shown after the heading: "Puzzle 12 · Hard". */
  difficultyLabel?: string;
  /**
   * One of several puzzles on a page: the heading is a small label ("Puzzle 3", the
   * style's `label` size) with the grid right under it, the two centred together in the box.
   */
  compact?: boolean;
}

export interface SudokuLayout {
  style: SudokuStyle;
  heading: HeadingLayout | null;
  /** The cells; the frame is centred on this square's edge. */
  grid: Box;
  cell: number;
  digitSize: number;
}

export type SudokuFit = { ok: true; layout: SudokuLayout } | DoesntFit;

/** What a drawing needs from a puzzle: its givens and, for answer mode, the solution. */
export interface SudokuGrids {
  /** 81 cells, row-major, 0 = empty. */
  readonly puzzle: readonly number[];
  readonly solution: readonly number[];
}

/** An empty grid (blank sudoku printables): drawn in puzzle mode it is the lines alone. */
export const BLANK_SUDOKU: SudokuGrids = Object.freeze({
  puzzle: Object.freeze(Array.from({ length: N * N }, () => 0)),
  solution: Object.freeze(Array.from({ length: N * N }, () => 0)),
});

function layout(
  style: SudokuStyle,
  box: Box,
  headingText: string | null,
  { largePrint, thumbnail, compact = false }: { largePrint: boolean; thumbnail: boolean; compact?: boolean },
): SudokuFit {
  const head = layoutHeading(headingText, box, { font: style.fonts.heading, ...(compact ? style.label : style.heading) });
  if (!head.ok) return head;
  const { top } = head;
  const frame = style.thickLine;
  const room = top - box.y;
  const cell = Math.min((box.width - frame) / N, (room - frame) / N, style.maxCell);
  const digitSize = cell * style.digitRatio;
  if (!(digitSize >= style.minDigitSize)) {
    const print = largePrint ? ' in large print' : '';
    const fix = thumbnail
      ? 'Put fewer solutions on each page or choose a larger trim size.'
      : compact
        ? 'Choose fewer puzzles per page or a larger page size.'
        : 'Choose a larger trim size or fewer puzzles per page.';
    return doesntFit(
      `This sudoku doesn’t fit${print}: its digits would be ${withUnit(oneDecimal(digitSize), 'pt')}, under the ${withUnit(style.minDigitSize, 'pt')} minimum. ${fix}`,
    );
  }
  const side = N * cell;
  // Pages centre the grid in the room below the heading; thumbnails sit under their label;
  // compact puzzles move label and grid down together, centring both in the box.
  const dy = compact ? (room - side - frame) / 2 : 0;
  const y = thumbnail || compact ? top - dy - frame / 2 - side : top - (room - side) / 2 - side;
  const grid = { x: box.x + (box.width - side) / 2, y, width: side, height: side };
  return { ok: true, layout: { style, heading: lowerHeading(head.heading, dy), grid, cell, digitSize } };
}

/**
 * Fit check for a sudoku: the layout the renderer will use in `box` (its digit size), or
 * why it doesn't fit. No fonts or puzzle needed.
 */
export function fitSudoku(box: Box, options: SudokuDrawOptions): SudokuFit {
  const largePrint = options.largePrint ?? false;
  const heading = puzzleHeading({ ...options, label: options.difficultyLabel });
  return layout(largePrint ? SUDOKU_STYLES.largePrint : SUDOKU_STYLES.standard, box, heading, { largePrint, thumbnail: false, compact: options.compact ?? false });
}

export function fitSudokuThumbnail(box: Box, { label, largePrint = false, largePrintAnswers = 'full' }: ThumbnailOptions): SudokuFit {
  const style = !largePrint ? SUDOKU_STYLES.thumbnail : largePrintAnswers === 'compact' ? SUDOKU_STYLES.thumbnailLargePrintCompact : SUDOKU_STYLES.thumbnailLargePrint;
  return layout(style, box, label, { largePrint, thumbnail: true });
}

/** Draws a laid-out sudoku (from fitSudoku, fitSudokuThumbnail or a sheet). */
export function renderSudoku(page: PdfPage, fit: SudokuLayout, result: SudokuGrids, mode: PuzzleMode): void {
  const { style, heading, grid, cell, digitSize } = fit;
  if (heading) page.text(heading.text, { x: heading.x, y: heading.baseline, font: heading.font, size: heading.size });

  for (let i = 0; i < N * N; i++) {
    const given = result.puzzle[i]!;
    const digit = given || (mode === 'answer' ? result.solution[i]! : 0);
    if (!digit) continue;
    const font = !given ? style.fonts.answers : mode === 'answer' ? style.fonts.answerGivens : style.fonts.givens;
    const text = String(digit);
    const cx = grid.x + ((i % N) + 0.5) * cell;
    const cy = grid.y + grid.height - (Math.floor(i / N) + 0.5) * cell;
    page.text(text, {
      x: cx - measureText(fontMetrics(font), text, digitSize) / 2,
      y: centredBaseline(font, digitSize, cy),
      font,
      size: digitSize,
      ...(!given && { shade: ANSWER_SHADE, role: 'answer' as const }),
    });
  }

  const right = grid.x + grid.width;
  const top = grid.y + grid.height;
  for (const thick of [false, true]) {
    const stroke = { width: thick ? style.thickLine : style.thinLine };
    for (let k = 1; k < N; k++) {
      if ((k % BOX === 0) !== thick) continue;
      const x = grid.x + k * cell;
      const y = top - k * cell;
      page.line({ x, y: grid.y }, { x, y: top }, stroke);
      page.line({ x: grid.x, y }, { x: right, y }, stroke);
    }
  }
  page.rect(grid, { stroke: { width: style.thickLine } });
}

/**
 * Draws a sudoku into `box`: heading, grid, givens, and in answer mode the filled-in
 * digits (regular, answer shade) with the givens in bold. Returns fitSudoku's answer;
 * draws nothing when it doesn't fit.
 */
export function drawSudoku(page: PdfPage, box: Box, result: SudokuResult, options: SudokuDrawOptions): SudokuFit {
  const fit = fitSudoku(box, options);
  if (fit.ok) renderSudoku(page, fit.layout, result, options.mode);
  return fit;
}

export function drawSudokuThumbnail(page: PdfPage, box: Box, result: SudokuResult, options: ThumbnailOptions): SudokuFit {
  const fit = fitSudokuThumbnail(box, options);
  if (fit.ok) renderSudoku(page, fit.layout, result, 'answer');
  return fit;
}
