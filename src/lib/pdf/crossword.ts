import type { ClueMap } from '@lib/clues';
import type { CrosswordResult } from '@lib/puzzles';
import { fontMetrics, type PdfFontId } from './fonts';
import { ANSWER_SHADE, LARGE_PRINT_COMPACT_ANSWER_MIN_FONT_PT } from './guards';
import { centredBaseline, doesntFit, layoutHeading, puzzleHeading, type DoesntFit, type HeadingLayout, type PuzzleMode } from './layout';
import { wrap } from './message-block';
import { sheetGrid, sheetPuzzleLabel, type SheetCount } from './sheet';
import type { Box, DrawSurface } from './surface';
import { measureText } from './text';
import type { ThumbnailOptions } from './wordsearch';

/*
 * A crossword page: heading, then 1, 2 or 4 puzzles in equal cells (sheet.ts). A puzzle is
 * its grid of squares with the Across and Down clues under it or beside it, flowed into
 * columns. The answer page is the same page with the letters in their squares in grey.
 *
 * One clue size serves the whole set, the largest at which every puzzle fits, so all pages
 * look alike. The layout needs the grids, so the fit check runs on the finished puzzles.
 */

export interface CrosswordStyle {
  fonts: { heading: PdfFontId; label: PdfFontId; clue: PdfFontId; group: PdfFontId; number: PdfFontId; answer: PdfFontId };
  heading: { size: number; minSize: number };
  label: { size: number; minSize: number };
  clue: { min: number; max: number };
  /** A grid square: never under `min`; a clue size is first tried with squares of `comfort`. */
  cell: { min: number; comfort: number; max: number };
  /** The square's number and answer letter: a share of the square, never under `min`. */
  number: { share: number; min: number };
  letter: { share: number; min: number };
}

export const CROSSWORD_STYLES: Record<'standard' | 'largePrint', CrosswordStyle> = {
  standard: {
    fonts: { heading: 'geist-semibold', label: 'geist-medium', clue: 'geist-regular', group: 'geist-semibold', number: 'geist-regular', answer: 'geist-semibold' },
    heading: { size: 18, minSize: 12 },
    label: { size: 12, minSize: 10 },
    clue: { min: 8, max: 12 },
    cell: { min: 15, comfort: 20, max: 30 },
    number: { share: 0.3, min: 7 },
    letter: { share: 0.55, min: 8 },
  },
  largePrint: {
    fonts: { heading: 'atkinson-bold', label: 'atkinson-bold', clue: 'atkinson-regular', group: 'atkinson-bold', number: 'atkinson-regular', answer: 'atkinson-bold' },
    heading: { size: 24, minSize: 16 },
    label: { size: 18, minSize: 16 },
    clue: { min: 16, max: 18 },
    cell: { min: 30, comfort: 32, max: 40 },
    number: { share: 0.3, min: 16 },
    letter: { share: 0.45, min: 16 },
  },
};

const LEADING = 1.25;
const LINE_WIDTH = 0.9;

export interface CrosswordPageOptions {
  largePrint: boolean;
  title?: string;
  perPage: SheetCount;
}

/** A set of crosswords as the maker and the PDF draw it. `clues` are by grid form. */
export interface CrosswordSet extends CrosswordPageOptions {
  results: readonly CrosswordResult[];
  clues: ClueMap;
}

interface Item {
  /** "3." before the first line of a clue; '' on the lines it runs on to and on titles. */
  number: string;
  text: string;
  title: boolean;
}

/** The two clue lists as lines no wider than `width`, a list's title first; kept-together runs. */
function clueRuns(result: CrosswordResult, clues: ClueMap, style: CrosswordStyle, size: number, width: number): Item[][] {
  const font = fontMetrics(style.fonts.clue);
  const hang = measureText(font, '00. ', size);
  return (['across', 'down'] as const).flatMap((direction) => {
    const runs = result.entries
      .filter((e) => e.direction === direction)
      .map((e) => {
        const text = `${clues[e.word] ?? ''} (${e.word.length})`.trim();
        return wrap(font, text.split(' '), size, width - hang, ' ').map((line, i) => ({ number: i ? '' : `${e.number}.`, text: line, title: false }));
      });
    // The list's title never stands at the foot of a column.
    if (runs[0]) runs[0] = [{ number: '', text: direction === 'across' ? 'Across' : 'Down', title: true }, ...runs[0]];
    return runs;
  });
}

/** Runs poured into columns of at most `lines` lines. */
function flow(runs: readonly Item[][], lines: number): Item[][] {
  const columns: Item[][] = [[]];
  for (const run of runs) {
    let column = columns.at(-1)!;
    if (column.length > 0 && column.length + run.length > lines) columns.push((column = []));
    column.push(...run);
  }
  return columns;
}

/** The clues in `count` columns as short as they can be: the columns and the lines of the tallest. */
function balance(runs: readonly Item[][], count: number): { columns: Item[][]; lines: number } {
  const total = runs.reduce((sum, run) => sum + run.length, 0);
  let lines = Math.max(Math.ceil(total / count), ...runs.map((run) => run.length));
  while (flow(runs, lines).length > count) lines++;
  const columns = flow(runs, lines);
  return { columns, lines: Math.max(...columns.map((c) => c.length)) };
}

interface Arrangement {
  cell: number;
  beside: boolean;
  columns: Item[][];
  columnWidth: number;
  columnGap: number;
  lines: number;
  gap: number;
}

/** The arrangement with the largest squares (at least `floor`) for clues of this size. */
function arrangeAt(result: CrosswordResult, clues: ClueMap, style: CrosswordStyle, size: number, width: number, height: number, floor: number): Arrangement | null {
  const rows = result.rows.length;
  const cols = result.rows[0]!.length;
  const gap = size;
  const columnGap = size * 1.5;
  // Columns no narrower than this read badly.
  const narrowest = size * 9;
  let best: Arrangement | null = null;
  const consider = (beside: boolean, count: number, columnWidth: number) => {
    if (columnWidth < narrowest) return;
    const { columns, lines } = balance(clueRuns(result, clues, style, size, columnWidth), count);
    const listHeight = lines * LEADING * size;
    const listWidth = count * columnWidth + (count - 1) * columnGap;
    // A point to spare: the outer lines reach past the squares.
    const across = (beside ? width - listWidth - gap : width) - 2;
    const down = (beside ? height : height - listHeight - gap) - 2;
    if (listHeight > height) return;
    const cell = Math.min(style.cell.max, Math.floor(Math.min(across / cols, down / rows) * 10) / 10);
    if (cell >= floor && (!best || cell > best.cell)) best = { cell, beside, columns, columnWidth, columnGap, lines, gap };
  };
  for (const count of [2, 3, 1]) consider(false, count, (width - (count - 1) * columnGap) / count);
  for (const count of [1, 2]) {
    for (const share of [0.32, 0.4, 0.5]) consider(true, count, (width * share - (count - 1) * columnGap) / count);
  }
  return best;
}

/*
 * A puzzle's arrangement depends only on its grid, its clues and the room, so it is kept:
 * a new title or another fit check of the same puzzles costs next to nothing.
 */
const arranged = new WeakMap<CrosswordResult, Map<string, Arrangement | null>>();

function arrangement(result: CrosswordResult, clues: ClueMap, style: CrosswordStyle, size: number, width: number, height: number, floor: number): Arrangement | null {
  let made = arranged.get(result);
  if (!made) arranged.set(result, (made = new Map()));
  const key = JSON.stringify([style.fonts.clue, size, width, height, floor, result.entries.map((e) => clues[e.word])]);
  let found = made.get(key);
  if (found === undefined) made.set(key, (found = arrangeAt(result, clues, style, size, width, height, floor)));
  return found;
}

export interface CrosswordPuzzleLayout {
  /** Puzzle and answer pages: each its own heading, both over the same places. */
  heading: Record<PuzzleMode, HeadingLayout | null>;
  cell: Box;
  label: HeadingLayout | null;
  /** Where the puzzle starts (below its label). */
  top: number;
  arrangement: Arrangement;
  clueSize: number;
}

export type CrosswordFit = { ok: true; style: CrosswordStyle; puzzles: CrosswordPuzzleLayout[] } | DoesntFit;

/** Where every puzzle of the set goes on its page of `box`'s size, or why one doesn't fit. */
export function fitCrosswordSet(box: Box, { results, clues, largePrint, title, perPage }: CrosswordSet): CrosswordFit {
  const style = largePrint ? CROSSWORD_STYLES.largePrint : CROSSWORD_STYLES.standard;
  const total = results.length;
  const numbered = total > 1;
  const places: Omit<CrosswordPuzzleLayout, 'arrangement' | 'clueSize'>[] = [];
  const labelFont = fontMetrics(style.fonts.label);
  for (let first = 0; first < total; first += perPage) {
    const head = (mode: PuzzleMode) =>
      layoutHeading(puzzleHeading({ mode, ...(title && { title }), ...(perPage === 1 && numbered && { puzzleNumber: first + 1 }) }), box, { font: style.fonts.heading, ...style.heading });
    const puzzle = head('puzzle');
    if (!puzzle.ok) return puzzle;
    const answer = head('answer');
    if (!answer.ok) return answer;
    const below = Math.min(puzzle.top, answer.top);
    const area = { x: box.x, y: box.y, width: box.width, height: below - box.y };
    const labelRoom = perPage > 1 && numbered ? 2 * style.label.size : 0;
    const cells = perPage === 1 ? [area] : sheetGrid(area, { count: perPage, largePrint, labelRoom, columns: perPage === 2 ? 1 : 2 });
    cells.slice(0, total - first).forEach((cell, i) => {
      const text = sheetPuzzleLabel(first + i);
      const size = style.label.size;
      const label = labelRoom ? { text, font: style.fonts.label, size, x: cell.x + (cell.width - measureText(labelFont, text, size)) / 2, baseline: cell.y + cell.height - labelFont.ascent * size } : null;
      places.push({ heading: { puzzle: puzzle.heading, answer: answer.heading }, cell, label, top: cell.y + cell.height - labelRoom });
    });
  }

  for (const floor of [style.cell.comfort, style.cell.min]) {
    for (let clueSize = style.clue.max; clueSize >= style.clue.min; clueSize -= 0.5) {
      const puzzles: CrosswordPuzzleLayout[] = [];
      for (const [i, place] of places.entries()) {
        const found = arrangement(results[i]!, clues, style, clueSize, place.cell.width, place.top - place.cell.y, floor);
        if (!found) break;
        puzzles.push({ ...place, arrangement: found, clueSize });
      }
      if (puzzles.length === places.length) return { ok: true, style, puzzles };
    }
  }
  return doesntFit(`These grids and clues don’t fit this page with clues of ${style.clue.min} pt or more.`);
}

/** The squares of a grid with its top left at (x, top): numbered (unless not), in answer mode with their letters in grey. */
export function renderCrosswordGrid(page: DrawSurface, result: CrosswordResult, { x, top, cell, mode, style, numbered = true }: { x: number; top: number; cell: number; mode: PuzzleMode; style: CrosswordStyle; numbered?: boolean }): void {
  const numbers = new Map((numbered ? result.entries : []).map((e) => [`${e.row},${e.col}`, e.number]));
  result.rows.forEach((row, r) => {
    [...row].forEach((letter, c) => {
      if (letter === '.') return;
      const left = x + c * cell;
      const bottom = top - (r + 1) * cell;
      page.rect({ x: left, y: bottom, width: cell, height: cell }, { stroke: { width: LINE_WIDTH } });
      const number = numbers.get(`${r},${c}`);
      if (number !== undefined) {
        const size = Math.max(style.number.min, cell * style.number.share);
        page.text(String(number), { x: left + 1.5, y: bottom + cell - 1.5 - fontMetrics(style.fonts.number).capHeight * size, font: style.fonts.number, size });
      }
      if (mode === 'answer') {
        const size = Math.max(style.letter.min, cell * style.letter.share);
        const font = style.fonts.answer;
        // Low in the square, clear of the number.
        page.text(letter, { x: left + (cell - measureText(fontMetrics(font), letter, size)) / 2, y: centredBaseline(font, size, bottom + cell * (numbered ? 0.38 : 0.5)), font, size, shade: ANSWER_SHADE, role: 'answer' });
      }
    });
  });
}

function renderPuzzle(page: DrawSurface, style: CrosswordStyle, layout: CrosswordPuzzleLayout, result: CrosswordResult, mode: PuzzleMode): void {
  const { cell: place, label, top, arrangement: a, clueSize } = layout;
  if (label) page.text(label.text, { x: label.x, y: label.baseline, font: label.font, size: label.size });
  const leading = LEADING * clueSize;
  const gridWidth = result.rows[0]!.length * a.cell;
  const gridHeight = result.rows.length * a.cell;
  const listWidth = a.columns.length * a.columnWidth + (a.columns.length - 1) * a.columnGap;
  const listHeight = a.lines * leading;
  const blockWidth = a.beside ? gridWidth + a.gap + listWidth : Math.max(gridWidth, listWidth);
  const blockHeight = a.beside ? Math.max(gridHeight, listHeight) : gridHeight + a.gap + listHeight;
  const blockTop = top - Math.max(0, (top - place.y - blockHeight) / 2);
  const left = place.x + (place.width - blockWidth) / 2;
  renderCrosswordGrid(page, result, { x: a.beside ? left : left + (blockWidth - gridWidth) / 2, top: blockTop - 0.5, cell: a.cell, mode, style });

  const listLeft = a.beside ? left + gridWidth + a.gap : left + (blockWidth - listWidth) / 2;
  const listTop = a.beside ? blockTop : blockTop - gridHeight - a.gap;
  const font = fontMetrics(style.fonts.clue);
  const hang = measureText(font, '00. ', clueSize);
  a.columns.forEach((column, c) => {
    const x = listLeft + c * (a.columnWidth + a.columnGap);
    column.forEach((item, i) => {
      const y = listTop - font.ascent * clueSize - i * leading;
      if (item.title) return page.text(item.text, { x, y, font: style.fonts.group, size: clueSize });
      if (item.number) page.text(item.number, { x: x + hang - measureText(font, `${item.number} `, clueSize), y, font: style.fonts.clue, size: clueSize });
      page.text(item.text, { x: x + hang, y, font: style.fonts.clue, size: clueSize });
    });
  });
}

/**
 * Draws the pages of a set. The set is fitted once for each box it is drawn into (odd and
 * even book pages have their gutter on opposite sides), however many pages it has.
 */
export function crosswordDrawer(set: CrosswordSet): (page: DrawSurface, box: Box, mode: PuzzleMode, sheet: number) => CrosswordFit {
  const fitted = new Map<string, CrosswordFit>();
  return (page, box, mode, sheet) => {
    const key = `${box.x} ${box.y} ${box.width} ${box.height}`;
    let fit = fitted.get(key);
    if (!fit) fitted.set(key, (fit = fitCrosswordSet(box, set)));
    if (!fit.ok) return fit;
    const first = sheet * set.perPage;
    const puzzles = fit.puzzles.slice(first, first + set.perPage);
    const heading = puzzles[0]!.heading[mode];
    if (heading) page.text(heading.text, { x: heading.x, y: heading.baseline, font: heading.font, size: heading.size });
    const { style } = fit;
    puzzles.forEach((layout, k) => renderPuzzle(page, style, layout, set.results[first + k]!, mode));
    return fit;
  };
}

/* A book's crossword (R31): one puzzle in its slot, and its solution thumbnail. */

export interface CrosswordSlotLayout {
  style: CrosswordStyle;
  heading: HeadingLayout | null;
  puzzle: CrosswordPuzzleLayout;
}

export type CrosswordSlotFit = { ok: true; layout: CrosswordSlotLayout } | DoesntFit;

export interface CrosswordSlotOptions {
  largePrint: boolean;
  /** "Puzzle 12". */
  label: string;
  /** One of several on the page: the small heading. */
  compact?: boolean;
}

/** The largest clue size at which the finished puzzle and its clues fit the slot under its heading. */
export function fitCrosswordSlot(box: Box, result: CrosswordResult, clues: ClueMap, { largePrint, label, compact = false }: CrosswordSlotOptions): CrosswordSlotFit {
  const style = largePrint ? CROSSWORD_STYLES.largePrint : CROSSWORD_STYLES.standard;
  const head = layoutHeading(label, box, { font: compact ? style.fonts.label : style.fonts.heading, ...(compact ? style.label : style.heading) });
  if (!head.ok) return head;
  const cell = { x: box.x, y: box.y, width: box.width, height: head.top - box.y };
  for (const floor of [style.cell.comfort, style.cell.min]) {
    for (let clueSize = style.clue.max; clueSize >= style.clue.min; clueSize -= 0.5) {
      const found = arrangement(result, clues, style, clueSize, cell.width, cell.height, floor);
      if (found) return { ok: true, layout: { style, heading: head.heading, puzzle: { heading: { puzzle: null, answer: null }, cell, label: null, top: head.top, arrangement: found, clueSize } } };
    }
  }
  return doesntFit(`This grid and its clues don’t fit this space with clues of ${style.clue.min} pt or more.`);
}

export function renderCrosswordSlot(page: DrawSurface, { style, heading, puzzle }: CrosswordSlotLayout, result: CrosswordResult): void {
  if (heading) page.text(heading.text, { x: heading.x, y: heading.baseline, font: heading.font, size: heading.size });
  renderPuzzle(page, style, puzzle, result, 'puzzle');
}

export interface CrosswordThumbnailLayout {
  style: CrosswordStyle;
  heading: HeadingLayout | null;
  x: number;
  top: number;
  cell: number;
}

export type CrosswordThumbnailFit = { ok: true; layout: CrosswordThumbnailLayout } | DoesntFit;

const THUMBNAIL = { maxCell: 24, largePrintMaxCell: 40, label: { size: 9, minSize: 7 }, largePrintLabel: { size: 16, minSize: 16 }, share: 0.55 };

/** A solution thumbnail: the label, then the grid with its letters. No numbers: they would not read. */
export function fitCrosswordThumbnail(box: Box, size: { cols: number; rows: number }, { label, largePrint = false, largePrintAnswers = 'full' }: ThumbnailOptions): CrosswordThumbnailFit {
  const base = largePrint ? CROSSWORD_STYLES.largePrint : CROSSWORD_STYLES.standard;
  const min = !largePrint ? 7 : largePrintAnswers === 'compact' ? LARGE_PRINT_COMPACT_ANSWER_MIN_FONT_PT : 16;
  const style: CrosswordStyle = { ...base, letter: { share: THUMBNAIL.share, min } };
  const head = layoutHeading(label, box, { font: style.fonts.label, ...(largePrint ? THUMBNAIL.largePrintLabel : THUMBNAIL.label) });
  if (!head.ok) return head;
  // A point to spare: the outer lines reach past the squares.
  const cell = Math.min(largePrint ? THUMBNAIL.largePrintMaxCell : THUMBNAIL.maxCell, (box.width - 2) / size.cols, (head.top - box.y - 2) / size.rows);
  if (!(cell * THUMBNAIL.share >= min)) return doesntFit(`This crossword doesn’t fit${largePrint ? ' in large print' : ''}. Put fewer solutions on each page or choose a larger trim size.`);
  return { ok: true, layout: { style, heading: head.heading, x: box.x + (box.width - size.cols * cell) / 2, top: head.top - 1, cell } };
}

export const crosswordSize = (result: CrosswordResult): { cols: number; rows: number } => ({ cols: result.rows[0]!.length, rows: result.rows.length });

export function drawCrosswordThumbnail(page: DrawSurface, box: Box, result: CrosswordResult, options: ThumbnailOptions): CrosswordThumbnailFit {
  const fit = fitCrosswordThumbnail(box, crosswordSize(result), options);
  if (!fit.ok) return fit;
  const { heading, style, x, top, cell } = fit.layout;
  if (heading) page.text(heading.text, { x: heading.x, y: heading.baseline, font: heading.font, size: heading.size });
  renderCrosswordGrid(page, result, { x, top, cell, mode: 'answer', style, numbered: false });
  return fit;
}
