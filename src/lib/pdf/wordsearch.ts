import type { WordSearchResult } from '@lib/puzzles';
import type { PdfDocument } from './document';
import type { PdfFontId } from './fonts';
import type { Box, PdfPage } from './page';
import { capsulePath } from './shapes';
import { fitTextInBox, measureText } from './text';

/*
 * Word search page: heading, letter grid, word bank. Layout is computed first and only
 * drawn if everything fits, so a "doesn't fit" answer leaves the page untouched.
 */

export interface WordSearchStyle {
  fonts: { heading: PdfFontId; letters: PdfFontId; words: PdfFontId };
  heading: { size: number; minSize: number };
  /** Letter size as a share of the cell size. */
  letterRatio: number;
  /** Smallest grid letter allowed; a grid that can't reach it doesn't fit. */
  minLetterSize: number;
  /** Largest cell, so a small grid on a big page doesn't balloon. */
  maxCell: number;
  /** Word bank text: preferred size, and how far it may shrink before the grid gives up. */
  bank: { size: number; minSize: number };
  frameWidth: number;
  gridLineWidth: number;
  /** Answer capsule outline. */
  answerWidth: number;
  /** Capsule radius as a share of the cell size: clears the letter, stays inside its cells. */
  answerRadius: number;
}

export const WORD_SEARCH_STYLES = {
  standard: {
    fonts: { heading: 'geist-semibold', letters: 'geist-medium', words: 'geist-regular' },
    heading: { size: 18, minSize: 12 },
    letterRatio: 0.58,
    minLetterSize: 8,
    maxCell: 40,
    bank: { size: 11, minSize: 9 },
    frameWidth: 1,
    gridLineWidth: 0.75,
    answerWidth: 1,
    answerRadius: 0.36,
  },
  largePrint: {
    fonts: { heading: 'atkinson-bold', letters: 'atkinson-regular', words: 'atkinson-regular' },
    heading: { size: 24, minSize: 16 },
    letterRatio: 0.6,
    minLetterSize: 16,
    maxCell: 54,
    bank: { size: 16, minSize: 14 },
    frameWidth: 1.25,
    gridLineWidth: 0.75,
    answerWidth: 1.5,
    answerRadius: 0.36,
  },
} as const satisfies Record<string, WordSearchStyle>;

export interface WordSearchDrawOptions {
  /** Answer key: each placed word outlined with a capsule. */
  showAnswers?: boolean;
  /** Atkinson Hyperlegible, grid letters ≥ 16 pt. */
  largePrint?: boolean;
  title?: string;
  puzzleNumber?: number;
  /** Default true. */
  wordBank?: boolean;
  /** Thin lines between cells (the grid always has a frame). Default false. */
  gridLines?: boolean;
}

export interface WordSearchLayout {
  style: WordSearchStyle;
  heading: { text: string; size: number; x: number; baseline: number } | null;
  /** The cells (the frame is centred on this rectangle's edge). */
  grid: Box;
  cell: number;
  letterSize: number;
  bank: { size: number; columns: string[][]; columnX: number[]; firstBaseline: number; lineHeight: number } | null;
}

export type WordSearchFit = { ok: true; layout: WordSearchLayout } | { ok: false; code: 'doesnt-fit'; error: string };

/** "Puzzle 12: Animals", "Solution 12: Animals", "Animals: solution"; null for no heading. */
export function wordSearchHeading({
  puzzleNumber,
  title,
  showAnswers = false,
}: Pick<WordSearchDrawOptions, 'puzzleNumber' | 'title' | 'showAnswers'>): string | null {
  const name = puzzleNumber === undefined ? null : `${showAnswers ? 'Solution' : 'Puzzle'} ${puzzleNumber}`;
  if (name && title) return `${name}: ${title}`;
  if (name) return name;
  if (title) return showAnswers ? `${title}: solution` : title;
  return showAnswers ? 'Solution' : null;
}

/** Word bank text sizes to try, largest first, in half points. */
function bankSizes({ size, minSize }: { size: number; minSize: number }): number[] {
  const sizes: number[] = [];
  for (let s = size; s >= minSize; s -= 0.5) sizes.push(s);
  return sizes;
}

/** Balanced columns (lengths differ by at most one, longer first), as many as fit the width. */
function bankColumns(widths: number[], words: string[], size: number, width: number) {
  const widest = Math.max(...widths);
  if (widest > width) return null;
  const gap = size * 2;
  const fit = Math.max(1, Math.min(words.length, Math.floor((width + gap) / (widest + gap))));
  const rows = Math.ceil(words.length / fit);
  const count = Math.ceil(words.length / rows);
  const columns: string[][] = [];
  let start = 0;
  for (let c = 0; c < count; c++) {
    const length = Math.floor(words.length / count) + (c < words.length % count ? 1 : 0);
    columns.push(words.slice(start, start + length));
    start += length;
  }
  return { columns, rows: columns[0]!.length, widest, gap };
}

const doesntFit = (error: string): WordSearchFit => ({ ok: false, code: 'doesnt-fit', error });
const oneDecimal = (n: number) => Math.floor(n * 10) / 10;

/** Where everything goes, or why it doesn't fit. Draws nothing. */
export function layoutWordSearch(
  doc: PdfDocument,
  box: Box,
  result: WordSearchResult,
  options: WordSearchDrawOptions,
): WordSearchFit {
  const style: WordSearchStyle = options.largePrint ? WORD_SEARCH_STYLES.largePrint : WORD_SEARCH_STYLES.standard;
  const rows = result.grid.length;
  const cols = result.grid[0]!.length;
  const frame = style.frameWidth;

  let top = box.y + box.height;
  let heading: WordSearchLayout['heading'] = null;
  const headingText = wordSearchHeading(options);
  if (headingText) {
    const font = doc.font(style.fonts.heading);
    const fit = fitTextInBox(font, headingText, { width: box.width, ...style.heading });
    if (!fit.ok) return doesntFit(`The heading “${headingText}” is too long for this page, even at ${style.heading.minSize} pt.`);
    const baseline = top - font.ascent * fit.size;
    heading = { text: headingText, size: fit.size, x: box.x + (box.width - measureText(font, headingText, fit.size)) / 2, baseline };
    top = baseline + font.descent * fit.size - style.heading.size * 0.75;
  }

  const wordsFont = doc.font(style.fonts.words);
  const words =
    options.wordBank === false ? null : result.placements.map((p) => p.display).sort((a, b) => a.localeCompare(b, 'en'));
  const minCell = style.minLetterSize / style.letterRatio;
  const gridWidth = box.width - frame;
  let gridHeight = 0;
  let cell = 0;

  for (const size of words ? bankSizes(style.bank) : [0]) {
    let bank: ReturnType<typeof bankColumns> = null;
    let bankHeight = 0;
    if (words) {
      bank = bankColumns(
        words.map((w) => measureText(wordsFont, w, size)),
        words,
        size,
        box.width,
      );
      if (!bank) continue;
      bankHeight = size * 1.5 + (bank.rows - 1) * size * 1.45 + (wordsFont.ascent - wordsFont.descent) * size;
    }
    gridHeight = top - box.y - frame - bankHeight;
    cell = Math.min(gridWidth / cols, gridHeight / rows, style.maxCell);
    if (cell < minCell) continue;

    const grid = { width: cols * cell, height: rows * cell, x: 0, y: 0 };
    const block = grid.height + frame + bankHeight;
    const blockTop = top - (top - box.y - block) / 2;
    grid.x = box.x + (box.width - grid.width) / 2;
    grid.y = blockTop - frame / 2 - grid.height;
    let bankLayout: WordSearchLayout['bank'] = null;
    if (bank) {
      const blockWidth = bank.columns.length * bank.widest + (bank.columns.length - 1) * bank.gap;
      const left = box.x + (box.width - blockWidth) / 2;
      bankLayout = {
        size,
        columns: bank.columns,
        columnX: bank.columns.map((_, i) => left + i * (bank.widest + bank.gap)),
        firstBaseline: grid.y - frame / 2 - size * 1.5 - wordsFont.ascent * size,
        lineHeight: size * 1.45,
      };
    }
    return { ok: true, layout: { style, heading, grid, cell, letterSize: cell * style.letterRatio, bank: bankLayout } };
  }

  if (cell === 0) return doesntFit(`The word list is too wide for this page, even at ${style.bank.minSize} pt.`);
  const maxCols = Math.floor(gridWidth / minCell);
  const maxRows = Math.floor(gridHeight / minCell);
  const print = options.largePrint ? ' in large print' : '';
  const why = `This ${rows} × ${cols} grid doesn’t fit${print}: its letters would be ${oneDecimal(Math.max(0, cell * style.letterRatio))} pt, under the ${style.minLetterSize} pt minimum.`;
  const most = Math.min(maxRows, maxCols);
  if (most < 10) return doesntFit(`${why} This page is too small for a word search${print}; choose a larger trim size.`);
  if (rows === cols) return doesntFit(`${why} Use a grid of ${most} × ${most} or smaller.`);
  return doesntFit(`${why} Use at most ${maxRows} rows and ${maxCols} columns.`);
}

/**
 * Draws a word search into `box` (a content box, or part of one): heading, grid, word
 * bank, and with `showAnswers` a capsule around each placed word. Returns the layout, or
 * the "doesn't fit" error without drawing anything. Same input, same drawing.
 */
export function drawWordSearch(page: PdfPage, box: Box, result: WordSearchResult, options: WordSearchDrawOptions): WordSearchFit {
  const fit = layoutWordSearch(page.doc, box, result, options);
  if (!fit.ok) return fit;
  const { style, heading, grid, cell, letterSize, bank } = fit.layout;

  if (heading) page.text(heading.text, { x: heading.x, y: heading.baseline, font: style.fonts.heading, size: heading.size });

  const centre = (row: number, col: number) => ({
    x: grid.x + (col + 0.5) * cell,
    y: grid.y + grid.height - (row + 0.5) * cell,
  });

  if (options.showAnswers) {
    for (const { cells } of result.placements) {
      const first = cells[0]!;
      const last = cells.at(-1)!;
      page.path(capsulePath(centre(first.row, first.col), centre(last.row, last.col), cell * style.answerRadius), {
        stroke: { width: style.answerWidth },
      });
    }
  }

  const letters = page.doc.font(style.fonts.letters);
  const lift = (letters.capHeight * letterSize) / 2;
  result.grid.forEach((row, r) => {
    row.forEach((letter, c) => {
      const { x, y } = centre(r, c);
      page.text(letter, { x: x - measureText(letters, letter, letterSize) / 2, y: y - lift, font: style.fonts.letters, size: letterSize });
    });
  });

  if (options.gridLines) {
    const line = { width: style.gridLineWidth };
    for (let c = 1; c < result.grid[0]!.length; c++) {
      const x = grid.x + c * cell;
      page.line({ x, y: grid.y }, { x, y: grid.y + grid.height }, line);
    }
    for (let r = 1; r < result.grid.length; r++) {
      const y = grid.y + r * cell;
      page.line({ x: grid.x, y }, { x: grid.x + grid.width, y }, line);
    }
  }
  page.rect(grid, { stroke: { width: style.frameWidth } });

  if (bank) {
    bank.columns.forEach((column, c) => {
      column.forEach((word, i) => {
        page.text(word, { x: bank.columnX[c]!, y: bank.firstBaseline - i * bank.lineHeight, font: style.fonts.words, size: bank.size });
      });
    });
  }
  return fit;
}
