import { gridForm, type ClueMap } from '@lib/clues';
import { withUnit } from '@lib/kdp';
import type { WordSearchResult } from '@lib/puzzles';
import { ENGINE_MIN_GRID_SIZE, MIN_GRID_SIZE } from '@lib/puzzles/wordsearch/limits';
import { shapeOutline, type ShapeId } from '@lib/puzzles/wordsearch/shapes';
import { fontMetrics, type PdfFontId } from './fonts';
import { ANSWER_SHADE, LARGE_PRINT_COMPACT_ANSWER_MIN_FONT_PT, type LargePrintAnswers } from './guards';
import { clueBlock, type ClueList } from './clue-block';
import { centredBaseline, doesntFit, layoutHeading, lowerHeading, oneDecimal, puzzleHeading, type DoesntFit, type HeadingLayout, type PuzzleMode } from './layout';
import type { Box, PathCommand, DrawSurface, Point } from './surface';
import { messageBlock, type MessageLine, type MessageStyle } from './message-block';
import { capsulePath } from './shapes';
import { measureText } from './text';

/*
 * Word search page: heading, letter grid, word bank. Layout is computed first and only
 * drawn if everything fits, so a "doesn't fit" answer leaves the page untouched. The
 * fit check (fitWordSearch) is that same layout, run before the puzzle exists.
 */

export interface WordSearchStyle {
  fonts: { heading: PdfFontId; letters: PdfFontId; answerLetters: PdfFontId; words: PdfFontId };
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
  /** Answer capsule outline (in ANSWER_SHADE). */
  answerWidth: number;
  /** Capsule radius as a share of the cell size: clears the letter, stays inside its cells. */
  answerRadius: number;
  /** Narrower for diagonal words: parallel diagonal neighbours are only √2/2 cells apart. */
  answerRadiusDiagonal: number;
  /**
   * The 'line' answer style: width as a share of the cell (never under `minWidth` pt), and
   * how far past the first and last letter centres it runs, in cells (round caps add half
   * the width more).
   */
  answerLine: { ratio: number; minWidth: number; extend: number };
  /** Text sizes of a hidden message's lines. */
  message: MessageStyle;
  /** Clue text sizes where the word bank's don't serve: solution thumbnails, which have no bank. */
  clue?: { size: number; minSize: number };
  /** Its sizes on a page of several puzzles, when smaller. */
  compactMessage?: MessageStyle;
}

/** How answer pages mark each word: a capsule outline around it, or a line through it. */
export type WordSearchAnswerStyle = 'capsule' | 'line';
export const WORD_SEARCH_ANSWER_STYLES: readonly WordSearchAnswerStyle[] = ['capsule', 'line'];
/** The answer style when none is given (owner's choice after T11; capsule stays available). */
export const DEFAULT_ANSWER_STYLE: WordSearchAnswerStyle = 'line';

const STANDARD: WordSearchStyle = {
  fonts: { heading: 'geist-semibold', letters: 'geist-medium', answerLetters: 'geist-semibold', words: 'geist-regular' },
  heading: { size: 18, minSize: 12 },
  letterRatio: 0.58,
  minLetterSize: 8,
  maxCell: 40,
  bank: { size: 11, minSize: 9 },
  frameWidth: 1,
  gridLineWidth: 0.75,
  answerWidth: 1,
  answerRadius: 0.36,
  answerRadiusDiagonal: 0.3,
  answerLine: { ratio: 0.15, minWidth: 1, extend: 0.2 },
  message: { size: 11, blank: 14 },
  compactMessage: { size: 9, blank: 11 },
};

const LARGE_PRINT: WordSearchStyle = {
  fonts: { heading: 'atkinson-bold', letters: 'atkinson-regular', answerLetters: 'atkinson-bold', words: 'atkinson-regular' },
  heading: { size: 24, minSize: 16 },
  letterRatio: 0.6,
  minLetterSize: 16,
  maxCell: 54,
  bank: { size: 18, minSize: 16 },
  frameWidth: 1.25,
  gridLineWidth: 0.75,
  answerWidth: 1.5,
  answerRadius: 0.36,
  answerRadiusDiagonal: 0.3,
  answerLine: { ratio: 0.15, minWidth: 1, extend: 0.2 },
  message: { size: 16, blank: 18 },
};

export const WORD_SEARCH_STYLES = {
  standard: STANDARD,
  largePrint: LARGE_PRINT,
  /** Answer thumbnails (solutions pages): label instead of heading, no word bank, 7 pt letters. */
  thumbnail: {
    ...STANDARD,
    fonts: { ...STANDARD.fonts, heading: 'geist-medium' },
    heading: { size: 9, minSize: 7 },
    letterRatio: 0.62,
    minLetterSize: 7,
    maxCell: 24,
    frameWidth: 0.75,
    message: { size: 7, blank: 7 },
    clue: { size: 7, minSize: 7 },
  },
  thumbnailLargePrint: {
    ...LARGE_PRINT,
    heading: { size: 16, minSize: 16 },
    maxCell: 40,
    frameWidth: 1,
    answerWidth: 1.25,
    message: { size: 16, blank: 16 },
    clue: { size: 16, minSize: 16 },
  },
  /** Large print with compact answers: letters may go down to 12 pt; the label stays at 16. */
  thumbnailLargePrintCompact: {
    ...LARGE_PRINT,
    heading: { size: 16, minSize: 16 },
    minLetterSize: LARGE_PRINT_COMPACT_ANSWER_MIN_FONT_PT,
    maxCell: 40,
    frameWidth: 1,
    answerWidth: 1.25,
    message: { size: 16, blank: 16 },
    clue: { size: 16, minSize: 16 },
  },
} as const satisfies Record<string, WordSearchStyle>;

/** The answer thumbnail style for these options. */
export function wordSearchThumbnailStyle({ largePrint = false, largePrintAnswers = 'full' }: Pick<ThumbnailOptions, 'largePrint' | 'largePrintAnswers'>): WordSearchStyle {
  if (!largePrint) return WORD_SEARCH_STYLES.thumbnail;
  return largePrintAnswers === 'compact' ? WORD_SEARCH_STYLES.thumbnailLargePrintCompact : WORD_SEARCH_STYLES.thumbnailLargePrint;
}

export interface WordSearchDrawOptions {
  /** 'answer': each placed word marked in grey (see `answerStyle`), its letters in semibold. */
  mode?: PuzzleMode;
  /** Answer marks: 'line' (default) runs through each word's letters, 'capsule' outlines it. */
  answerStyle?: WordSearchAnswerStyle;
  /** Atkinson Hyperlegible, every text item ≥ 16 pt. */
  largePrint?: boolean;
  title?: string;
  puzzleNumber?: number;
  /** Default true. */
  wordBank?: boolean;
  /** Thin lines between cells (the grid always has a frame). Default false. */
  gridLines?: boolean;
  /**
   * One of several puzzles on a page: the heading (at its full size) sits right above the
   * grid, and heading, grid and word bank are centred together in the box.
   */
  compact?: boolean;
  /**
   * Raise the grid letters' floor above the style's (jumbo print: `JUMBO_PRINT`). A grid that
   * can't reach it doesn't fit. Never lowers the style's own minimum.
   */
  minLetterPt?: number;
  /**
   * Raise the cell cap so grid letters may grow to this size (jumbo print); never lowers the
   * style's own cap.
   */
  maxLetterPt?: number;
  /** Raise the word bank's floor (and its starting size) above the style's; never lowers it. */
  minBankPt?: number;
  /** Clue mode: a clue for each word (by grid form) prints instead of the word bank. */
  clues?: ClueMap;
}

/** What a word search page needs to be laid out, known before the puzzle is generated. */
export interface WordSearchSpec {
  rows: number;
  cols: number;
  /** Word bank entries (display forms), in any order. */
  words: readonly string[];
  /** A hidden message, as typed: its blanks (or, on the answer page, the message) go under the word bank. */
  message?: string;
  /** Clue mode: the clues that replace the word bank. */
  clues?: ClueList;
}

export interface WordSearchLayout {
  style: WordSearchStyle;
  heading: HeadingLayout | null;
  /** The cells (the frame is centred on this rectangle's edge). */
  grid: Box;
  cell: number;
  letterSize: number;
  bank: { size: number; columns: string[][]; columnX: number[]; firstBaseline: number; lineHeight: number } | null;
  /** The hidden message's lines for the puzzle and the answer page; only with a message. */
  message?: { puzzle: MessageLine[]; answer: MessageLine[] };
  /** The numbered clues of each page; only in clue mode. */
  clues?: { puzzle: MessageLine[]; answer: MessageLine[] };
}

/** The largest grid that fits at the minimum letter size (word bank at its minimum); null if nothing can. */
export type GridLimit = { rows: number; cols: number } | null;

export type WordSearchFit = ({ ok: true; layout: WordSearchLayout } | DoesntFit) & { largest: GridLimit };

/** The clues of these words, in their order; a word without one has an empty clue. */
export const clueEntries = (words: readonly string[], clues: ClueMap): ClueList['entries'] =>
  words.map((word) => ({ word: word.trim(), clue: clues[gridForm(word) ?? ''] ?? '' }));

export const wordSearchSpec = (result: WordSearchResult, clues?: ClueMap): WordSearchSpec => ({
  rows: result.grid.length,
  cols: result.grid[0]!.length,
  words: result.placements.map((p) => p.display),
  ...(result.settings?.message && { message: result.settings.message }),
  ...(clues && { clues: { entries: clueEntries(result.placements.map((p) => p.display), clues) } }),
});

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

/** Most cells of at least `min` that fit `length` (the same test the layout applies). */
export function mostCells(length: number, min: number): number {
  let n = Math.max(0, Math.floor(length / min));
  while (n > 0 && length / n < min) n--;
  while (length / (n + 1) >= min) n++;
  return n;
}

function layout(
  style: WordSearchStyle,
  box: Box,
  { rows, cols, words: unsorted, message, clues }: WordSearchSpec,
  {
    headingText,
    wordBank,
    largePrint,
    thumbnail = false,
    compact = false,
    smallestGrid = MIN_GRID_SIZE,
  }: { headingText: string | null; wordBank: boolean; largePrint: boolean; thumbnail?: boolean; compact?: boolean; smallestGrid?: number },
): WordSearchFit {
  const frame = style.frameWidth;
  const head = layoutHeading(headingText, box, { font: style.fonts.heading, ...style.heading });
  if (!head.ok) return { ...head, largest: null };
  const { heading, top } = head;

  const wordsFont = fontMetrics(style.fonts.words);
  // Clues take the word bank's place, and solution thumbnails print them too.
  const words = wordBank && !clues ? [...unsorted].sort((a, b) => a.localeCompare(b, 'en')) : null;
  const minCell = style.minLetterSize / style.letterRatio;
  const gridWidth = box.width - frame;
  let gridHeight = 0;
  let cell = 0;
  let found: WordSearchLayout | null = null;
  const hidden = messageBlock(message, { font: style.fonts.words, style: (compact && style.compactMessage) || style.message, width: box.width, answerOnly: thumbnail, compact });
  const messageHeight = hidden?.height ?? 0;

  const textSizes = clues ? bankSizes(style.clue ?? style.bank) : words ? bankSizes(style.bank) : [0];
  for (const size of textSizes) {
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
    const listed = clues ? clueBlock(clues, { font: style.fonts.words, size, box, compact: compact || thumbnail }) : null;
    if (listed) bankHeight = listed.height;
    gridHeight = top - box.y - frame - bankHeight - messageHeight;
    cell = Math.min(gridWidth / cols, gridHeight / rows, style.maxCell);
    if (found || cell < minCell) continue;

    const grid = { width: cols * cell, height: rows * cell, x: 0, y: 0 };
    const block = grid.height + frame + bankHeight + messageHeight;
    // Pages centre the grid and bank in the room below the heading; thumbnails sit under their
    // label; compact puzzles move the heading down with them, centring all three in the box.
    const dy = compact ? (top - box.y - block) / 2 : 0;
    const blockTop = thumbnail || compact ? top - dy : top - (top - box.y - block) / 2;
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
    found = {
      style,
      heading: lowerHeading(heading, dy),
      grid,
      cell,
      letterSize: cell * style.letterRatio,
      bank: bankLayout,
      ...(listed && { clues: listed.place(grid.y - frame / 2) }),
      ...(hidden && { message: hidden.place(grid.y - frame / 2 - bankHeight, box.x, box.width) }),
    };
  }

  // The loop ends at the smallest bank size, which leaves the grid the most room.
  if (cell === 0) {
    return { ...doesntFit(`The word list is too wide for this page, even at ${withUnit(style.bank.minSize, 'pt')}.`), largest: null };
  }
  const maxCols = mostCells(gridWidth, minCell);
  const maxRows = mostCells(gridHeight, minCell);
  const largest = maxRows > 0 && maxCols > 0 ? { rows: maxRows, cols: maxCols } : null;
  if (found) return { ok: true, layout: found, largest };

  const print = largePrint ? ' in large print' : '';
  const orShorter = hidden ? ' A shorter hidden message leaves the grid more room.' : '';
  if (clues && gridWidth / cols >= minCell) {
    // The clues are what leaves no room: say so, and what to change.
    const most = Math.min(maxRows, maxCols);
    const smaller = most >= smallestGrid && !thumbnail ? ', use a smaller grid' : '';
    const fewer = thumbnail ? 'put fewer solutions on each page, ' : '';
    const change = `${fewer}shorten the clues, use fewer words${smaller} or choose a larger trim size`;
    const min = withUnit(style.minLetterSize, 'pt');
    return { ...doesntFit(`The clues leave this ${rows} × ${cols} grid too little room${print}: its letters would be under the ${min} minimum. ${change[0]!.toUpperCase()}${change.slice(1)}.`), largest };
  }
  const why = `This ${rows} × ${cols} grid doesn’t fit${print}: its letters would be ${withUnit(oneDecimal(cell * style.letterRatio), 'pt')}, under the ${withUnit(style.minLetterSize, 'pt')} minimum.`;
  if (thumbnail) return { ...doesntFit(`${why} Put fewer solutions on each page or choose a larger trim size.${orShorter}`), largest };
  const most = Math.min(maxRows, maxCols);
  if (most < smallestGrid) return { ...doesntFit(`${why} This page is too small for a word search${print}; choose a larger trim size.${orShorter}`), largest };
  if (rows === cols) return { ...doesntFit(`${why} Use a grid of ${most} × ${most} or smaller.${orShorter}`), largest };
  return { ...doesntFit(`${why} Use at most ${maxRows} rows and ${maxCols} columns.${orShorter}`), largest };
}

/** The style with its letter and word bank floors (and its cell cap) raised to the options' values (never lowered). */
function withMinimums(
  style: WordSearchStyle,
  { minLetterPt, maxLetterPt, minBankPt }: Pick<WordSearchDrawOptions, 'minLetterPt' | 'maxLetterPt' | 'minBankPt'>,
): WordSearchStyle {
  if (minLetterPt === undefined && maxLetterPt === undefined && minBankPt === undefined) return style;
  const bank = minBankPt ?? 0;
  return {
    ...style,
    minLetterSize: Math.max(style.minLetterSize, minLetterPt ?? 0),
    maxCell: Math.max(style.maxCell, (maxLetterPt ?? 0) / style.letterRatio),
    bank: { size: Math.max(style.bank.size, bank), minSize: Math.max(style.bank.minSize, bank) },
  };
}

/**
 * Fit check for a word search page: the layout the renderer will use for this grid and
 * word list (its letter size), or why it doesn't fit; either way the largest grid that
 * fits. Needs no fonts and no puzzle, so the UI can call it before generating.
 */
export function fitWordSearch(box: Box, spec: WordSearchSpec, options: WordSearchDrawOptions): WordSearchFit {
  const largePrint = options.largePrint ?? false;
  return layout(withMinimums(largePrint ? WORD_SEARCH_STYLES.largePrint : WORD_SEARCH_STYLES.standard, options), box, spec, {
    headingText: puzzleHeading(options),
    wordBank: options.wordBank !== false,
    largePrint,
    compact: options.compact ?? false,
    // Jumbo grids may be as small as the engine allows; the makers start at 10.
    smallestGrid: options.minLetterPt === undefined ? MIN_GRID_SIZE : ENGINE_MIN_GRID_SIZE,
  });
}

/** Fit check for an answer thumbnail: grid and label only. */
export function fitWordSearchThumbnail(box: Box, spec: WordSearchSpec, options: ThumbnailOptions): WordSearchFit {
  const { label, largePrint = false } = options;
  return layout(wordSearchThumbnailStyle(options), box, spec, { headingText: label, wordBank: false, largePrint, thumbnail: true });
}

export interface ThumbnailOptions {
  /** "Puzzle 12". */
  label: string;
  largePrint?: boolean;
  /** Large print only: 'compact' lets grid letters and digits go down to 12 pt (default 'full', 16 pt). */
  largePrintAnswers?: LargePrintAnswers;
}

export interface WordSearchThumbnailOptions extends ThumbnailOptions {
  answerStyle?: WordSearchAnswerStyle;
  /** Clue mode: each word and its clue under the solution. */
  clues?: ClueMap;
}

/** One word's answer mark in page points, in ANSWER_SHADE: a capsule outline or a round-capped line. */
export type AnswerMark =
  | { shape: 'capsule'; path: PathCommand[]; width: number }
  | { shape: 'line'; from: Point; to: Point; width: number };

/** Centre of a grid cell in page points. */
export function cellCentre({ grid, cell }: Pick<WordSearchLayout, 'grid' | 'cell'>, row: number, col: number): Point {
  return { x: grid.x + (col + 0.5) * cell, y: grid.y + grid.height - (row + 0.5) * cell };
}

/**
 * The answer marks for a laid-out grid, one per placement in order. The PDF renderer draws
 * these and the web preview draws the same shapes, so the two always agree.
 */
export function answerMarks(
  layout: Pick<WordSearchLayout, 'style' | 'grid' | 'cell'>,
  placements: readonly Pick<WordSearchResult['placements'][number], 'cells'>[],
  answerStyle: WordSearchAnswerStyle = DEFAULT_ANSWER_STYLE,
): AnswerMark[] {
  const { style, cell } = layout;
  return placements.map(({ cells }) => {
    const first = cells[0]!;
    const last = cells.at(-1)!;
    const a = cellCentre(layout, first.row, first.col);
    const b = cellCentre(layout, last.row, last.col);
    if (answerStyle === 'line') {
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      const reach = style.answerLine.extend * cell;
      const u = { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
      return {
        shape: 'line',
        from: { x: a.x - u.x * reach, y: a.y - u.y * reach },
        to: { x: b.x + u.x * reach, y: b.y + u.y * reach },
        width: Math.max(style.answerLine.minWidth, style.answerLine.ratio * cell),
      };
    }
    const diagonal = first.row !== last.row && first.col !== last.col;
    const radius = cell * (diagonal ? style.answerRadiusDiagonal : style.answerRadius);
    return { shape: 'capsule', path: capsulePath(a, b, radius), width: style.answerWidth };
  });
}

/** A shaped grid's frame: its outline in page points. */
export function shapeFrame({ grid, cell }: Pick<WordSearchLayout, 'grid' | 'cell'>, shape: ShapeId, size: number): PathCommand[] {
  return shapeOutline(shape, size).flatMap((loop): PathCommand[] => [
    ...loop.map(([x, y], i): PathCommand => ({ op: i === 0 ? 'M' : 'L', x: grid.x + x * cell, y: grid.y + grid.height - y * cell })),
    { op: 'Z' },
  ]);
}

/** Draws a laid-out word search (from fitWordSearch or fitWordSearchThumbnail). */
export function renderWordSearch(
  page: DrawSurface,
  fit: WordSearchLayout,
  result: WordSearchResult,
  { mode, gridLines, answerStyle }: { mode: PuzzleMode; gridLines: boolean; answerStyle: WordSearchAnswerStyle },
): void {
  const { style, heading, grid, cell, letterSize, bank, message, clues } = fit;
  if (heading) page.text(heading.text, { x: heading.x, y: heading.baseline, font: heading.font, size: heading.size });

  // Marks first, so the letters sit on top of them.
  const found = new Set<string>();
  if (mode === 'answer') {
    for (const mark of answerMarks(fit, result.placements, answerStyle)) {
      const stroke = { width: mark.width, shade: ANSWER_SHADE };
      if (mark.shape === 'line') page.line(mark.from, mark.to, stroke, { role: 'answer', cap: 'round' });
      else page.path(mark.path, { stroke }, { role: 'answer' });
    }
    for (const { cells } of result.placements) for (const c of cells) found.add(`${c.row},${c.col}`);
  }

  result.grid.forEach((row, r) => {
    row.forEach((letter, c) => {
      // '' is a cell outside a shaped grid.
      if (letter === '') return;
      const { x, y } = cellCentre(fit, r, c);
      const font = found.has(`${r},${c}`) ? style.fonts.answerLetters : style.fonts.letters;
      const width = measureText(fontMetrics(font), letter, letterSize);
      page.text(letter, { x: x - width / 2, y: centredBaseline(font, letterSize, y), font, size: letterSize });
    });
  });

  const shape = result.settings?.shape;
  if (gridLines && shape) {
    // In a shape, only between two of its cells; the outline does the rest.
    const line = { width: style.gridLineWidth };
    result.grid.forEach((row, r) => {
      row.forEach((letter, c) => {
        if (letter === '') return;
        const x = grid.x + c * cell;
        const top = grid.y + grid.height - r * cell;
        if (c > 0 && row[c - 1] !== '') page.line({ x, y: top - cell }, { x, y: top }, line);
        if (r > 0 && result.grid[r - 1]![c] !== '') page.line({ x, y: top }, { x: x + cell, y: top }, line);
      });
    });
  } else if (gridLines) {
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
  if (shape) page.path(shapeFrame(fit, shape, result.grid.length), { stroke: { width: style.frameWidth } });
  else page.rect(grid, { stroke: { width: style.frameWidth } });

  if (bank) {
    bank.columns.forEach((column, c) => {
      column.forEach((word, i) => {
        page.text(word, { x: bank.columnX[c]!, y: bank.firstBaseline - i * bank.lineHeight, font: style.fonts.words, size: bank.size });
      });
    });
  }
  for (const line of clues?.[mode] ?? []) page.text(line.text, { x: line.x, y: line.baseline, font: line.font, size: line.size });
  for (const line of message?.[mode] ?? []) page.text(line.text, { x: line.x, y: line.baseline, font: line.font, size: line.size });
}

/**
 * Draws a word search into `box` (a content box, or part of one): heading, grid, word
 * bank, and in answer mode a grey mark on each placed word (capsule or line) with its
 * letters in semibold. Returns fitWordSearch's answer; draws nothing when it doesn't fit.
 */
export function drawWordSearch(page: DrawSurface, box: Box, result: WordSearchResult, options: WordSearchDrawOptions): WordSearchFit {
  const fit = fitWordSearch(box, wordSearchSpec(result, options.clues), options);
  if (fit.ok) {
    renderWordSearch(page, fit.layout, result, {
      mode: options.mode ?? 'puzzle',
      gridLines: options.gridLines ?? false,
      answerStyle: options.answerStyle ?? DEFAULT_ANSWER_STYLE,
    });
  }
  return fit;
}

/** A compact solution: grid with grey answer marks and a label, no word bank. */
export function drawWordSearchThumbnail(page: DrawSurface, box: Box, result: WordSearchResult, options: WordSearchThumbnailOptions): WordSearchFit {
  const fit = fitWordSearchThumbnail(box, wordSearchSpec(result, options.clues), options);
  if (fit.ok) renderWordSearch(page, fit.layout, result, { mode: 'answer', gridLines: false, answerStyle: options.answerStyle ?? DEFAULT_ANSWER_STYLE });
  return fit;
}
