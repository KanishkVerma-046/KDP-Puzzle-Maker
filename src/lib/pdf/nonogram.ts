import { NONOGRAM_MAX_RUNS, type NonogramSize } from '@lib/puzzles/nonogram/limits';
import { NONOGRAM_PICTURES } from '@lib/puzzles/nonogram/pictures';
import type { NonogramResult } from '@lib/puzzles';
import { fontMetrics, type PdfFontId } from './fonts';
import { ANSWER_SHADE, SHADES } from './guards';
import { centredBaseline, doesntFit, layoutHeading, puzzleHeading, type DoesntFit, type HeadingLayout, type PuzzleMode } from './layout';
import { wrap } from './message-block';
import { sheetGrid, sheetPuzzleLabel, type SheetCount } from './sheet';
import type { Box, DrawSurface, PathCommand } from './surface';
import { measureText } from './text';

/*
 * A nonogram page: heading and instruction, then 1, 2, 4 or 6 puzzles in equal cells
 * (sheet.ts). A puzzle is its grid with the row numbers on the left and the column numbers
 * above, in squares of the same size. The answer page is the same page with the picture
 * shaded in grey and, for the picture set, its name over each puzzle.
 *
 * Every size comes from the grid size alone (room for the most numbers a line of that size
 * may have): all puzzles of a set look alike, and the check the page runs before making
 * anything is the layout the PDF draws.
 */

export interface NonogramStyle {
  fonts: { heading: PdfFontId; label: PdfFontId; hint: PdfFontId; clue: PdfFontId };
  heading: { size: number; minSize: number };
  label: { size: number; minSize: number };
  instruction: number;
  /** A square: the numbers are `CLUE` of it, so `min` sets the smallest number. */
  cell: { min: number; max: number };
}

export const NONOGRAM_STYLES: Record<'standard' | 'largePrint', NonogramStyle> = {
  standard: {
    fonts: { heading: 'geist-semibold', label: 'geist-medium', hint: 'geist-regular', clue: 'geist-medium' },
    heading: { size: 18, minSize: 12 },
    label: { size: 12, minSize: 9 },
    instruction: 11,
    cell: { min: 12, max: 30 },
  },
  largePrint: {
    fonts: { heading: 'atkinson-bold', label: 'atkinson-bold', hint: 'atkinson-regular', clue: 'atkinson-bold' },
    heading: { size: 24, minSize: 16 },
    label: { size: 18, minSize: 16 },
    instruction: 16,
    cell: { min: 25, max: 36 },
  },
};

export const NONOGRAM_INSTRUCTION = 'Shade the squares. Each number is one run of shaded squares, in order.';

/** A number's size as a share of its square. */
const CLUE = 0.64;
const LEADING = 1.3;
const THIN = 0.75;
const THICK = 1.75;

export interface NonogramPageOptions {
  mode: PuzzleMode;
  largePrint: boolean;
  title?: string;
  perPage: SheetCount;
  /** Puzzles in the whole set, and the index of the first on this page. */
  total: number;
  first: number;
  /** Grid side of every puzzle. */
  size: NonogramSize;
  /** Whether the answers carry picture names. */
  named: boolean;
}

export interface NonogramPageLayout {
  heading: HeadingLayout | null;
  instruction: HeadingLayout[];
  /** The puzzles' places, in reading order. */
  cells: Box[];
  /** Height kept over each puzzle for its label. */
  labelRoom: number;
  style: NonogramStyle;
  size: NonogramSize;
  cell: number;
}

export type NonogramFit = { ok: true; layout: NonogramPageLayout } | DoesntFit;

/** The label over puzzle `index`: its number, and on an answer page its picture's name. */
export function nonogramLabel(index: number, { perPage, total, mode, name }: { perPage: number; total: number; mode: PuzzleMode; name: string | null }): string | null {
  const number = perPage > 1 && total > 1 ? sheetPuzzleLabel(index) : null;
  const named = mode === 'answer' ? name : null;
  return number && named ? `${number}: ${named}` : (number ?? named);
}

const longestName = (size: NonogramSize): string => NONOGRAM_PICTURES[size].reduce((a, p) => (p.name.length > a.length ? p.name : a), '');

/** The instruction, centred under the heading, on as many lines as it needs. */
function instructionLines(style: NonogramStyle, box: Box, top: number): { lines: HeadingLayout[]; bottom: number } {
  const font = fontMetrics(style.fonts.hint);
  const size = style.instruction;
  const lines = wrap(font, NONOGRAM_INSTRUCTION.split(' '), size, box.width, ' ').map((text, i) => ({
    text,
    font: style.fonts.hint,
    size,
    x: box.x + (box.width - measureText(font, text, size)) / 2,
    baseline: top - font.ascent * size - i * size * LEADING,
  }));
  return { lines, bottom: top - lines.length * size * LEADING - size };
}

/** Fit check for one page of nonograms in `box`. Needs the grid size, not the puzzles. */
export function fitNonogramPage(box: Box, options: NonogramPageOptions): NonogramFit {
  const { mode, largePrint, title, perPage, total, first, size, named } = options;
  const style = largePrint ? NONOGRAM_STYLES.largePrint : NONOGRAM_STYLES.standard;
  const numbered = total > 1;
  const head = (m: PuzzleMode) =>
    layoutHeading(puzzleHeading({ mode: m, ...(title && { title }), ...(perPage === 1 && numbered && { puzzleNumber: first + 1 }) }), box, {
      font: style.fonts.heading,
      ...style.heading,
    });
  const puzzle = head('puzzle');
  if (!puzzle.ok) return puzzle;
  const answer = head('answer');
  if (!answer.ok) return answer;
  // Both pages start below the lower of the two headings, so the answers sit where the squares do.
  const instruction = instructionLines(style, box, Math.min(puzzle.top, answer.top));
  const area = { x: box.x, y: box.y, width: box.width, height: instruction.bottom - box.y };
  const labelled = named || (perPage > 1 && numbered);
  const labelRoom = labelled ? 2 * style.label.size : 0;
  const cells = perPage === 1 ? [area] : sheetGrid(area, { count: perPage, largePrint, labelRoom, columns: perPage === 2 ? 1 : 2 });
  const squares = size + NONOGRAM_MAX_RUNS[size];
  // A point each side to spare: the outer lines reach past the squares.
  const cell = Math.min(style.cell.max, Math.floor(((Math.min(cells[0]!.width, cells[0]!.height - labelRoom) - 2) / squares) * 10) / 10);
  if (!(cell >= style.cell.min)) return doesntFit(`A ${size} × ${size} grid and its numbers don’t fit this page.`);
  const widest = nonogramLabel(total - 1, { perPage, total, mode: 'answer', name: named ? longestName(size) : null });
  if (widest && !layoutHeading(widest, cells[0]!, { font: style.fonts.label, ...style.label }).ok) return doesntFit('The puzzle labels don’t fit this page.');
  return {
    ok: true,
    layout: { heading: (mode === 'answer' ? answer : puzzle).heading, instruction: mode === 'answer' ? [] : instruction.lines, cells, labelRoom, style, size, cell },
  };
}

const box = (x: number, y: number, width: number, height: number): PathCommand[] => [
  { op: 'M', x, y },
  { op: 'L', x: x + width, y },
  { op: 'L', x: x + width, y: y + height },
  { op: 'L', x, y: y + height },
  { op: 'Z' },
];

/** One puzzle, the top left of its numbers-and-grid block at (x, top). */
export function renderNonogramGrid(page: DrawSurface, puzzle: NonogramResult, { x, top, cell, mode, font }: { x: number; top: number; cell: number; mode: PuzzleMode; font: PdfFontId }): void {
  const size = puzzle.settings.size;
  const room = NONOGRAM_MAX_RUNS[size] * cell;
  const left = x + room;
  const gridTop = top - room;
  const right = left + size * cell;
  const bottom = gridTop - size * cell;
  // One path for each kind of mark: a full set's preview stays light.
  if (mode === 'answer') {
    const shaded = puzzle.rows.flatMap((row, r) =>
      [...row.matchAll(/#+/g)].flatMap((run) => box(left + run.index * cell, gridTop - (r + 1) * cell, run[0].length * cell, cell)),
    );
    if (shaded.length) page.path(shaded, { fill: ANSWER_SHADE }, { role: 'answer' });
  }
  const rules: PathCommand[] = [];
  const thin: PathCommand[] = [];
  const thick: PathCommand[] = [];
  const line = (into: PathCommand[], x1: number, y1: number, x2: number, y2: number) => into.push({ op: 'M', x: x1, y: y1 }, { op: 'L', x: x2, y: y2 });
  for (let i = 0; i <= size; i++) {
    // Grey rules through the numbers lead the eye to their row or column.
    line(rules, x, gridTop - i * cell, left, gridTop - i * cell);
    line(rules, left + i * cell, top, left + i * cell, gridTop);
    const into = i % 5 === 0 || i === size ? thick : thin;
    line(into, left, gridTop - i * cell, right, gridTop - i * cell);
    line(into, left + i * cell, gridTop, left + i * cell, bottom);
  }
  page.path(rules, { stroke: { width: THIN, shade: SHADES.mid } });
  page.path(thin, { stroke: { width: THIN } });
  page.path(thick, { stroke: { width: THICK } }, { cap: 'square' });
  const fontSize = cell * CLUE;
  const metrics = fontMetrics(font);
  const number = (value: number, cx: number, cy: number) => {
    const text = String(value);
    page.text(text, { x: cx - measureText(metrics, text, fontSize) / 2, y: centredBaseline(font, fontSize, cy), font, size: fontSize });
  };
  puzzle.rowClues.forEach((runs, r) => {
    const shown = runs.length ? runs : [0];
    shown.forEach((value, k) => number(value, left - (shown.length - k - 0.5) * cell, gridTop - (r + 0.5) * cell));
  });
  puzzle.colClues.forEach((runs, c) => {
    const shown = runs.length ? runs : [0];
    shown.forEach((value, k) => number(value, left + (c + 0.5) * cell, gridTop + (shown.length - k - 0.5) * cell));
  });
}

/** A set of nonograms as the maker and the PDF draw it. */
export interface NonogramSet {
  results: readonly NonogramResult[];
  perPage: SheetCount;
  largePrint: boolean;
  title?: string | undefined;
}

/** Draws page `sheet` (from 0) of the set into `box`, in puzzle or answer mode; nothing when it doesn't fit. */
export function drawNonogramSheet(page: DrawSurface, box: Box, { results, perPage, largePrint, title }: NonogramSet, mode: PuzzleMode, sheet: number): NonogramFit {
  const size = results[0]!.settings.size;
  if (results.some((r) => r.settings.size !== size)) throw new Error('The puzzles of one set must share a grid size.');
  const total = results.length;
  const first = sheet * perPage;
  const fit = fitNonogramPage(box, { mode, largePrint, ...(title && { title }), perPage, total, first, size, named: results.some((r) => r.name !== null) });
  if (!fit.ok) return fit;
  const { heading, instruction, cells, labelRoom, style, cell } = fit.layout;
  for (const line of [heading, ...instruction]) if (line) page.text(line.text, { x: line.x, y: line.baseline, font: line.font, size: line.size });
  const block = (size + NONOGRAM_MAX_RUNS[size]) * cell;
  results.slice(first, first + perPage).forEach((result, k) => {
    const place = cells[k]!;
    // Label and block together, centred in the place.
    const top = place.y + place.height - Math.max(0, (place.height - labelRoom - block) / 2);
    const text = nonogramLabel(first + k, { perPage, total, mode, name: result.name });
    const label = text ? layoutHeading(text, { ...place, height: top - place.y }, { font: style.fonts.label, ...style.label }) : null;
    if (label?.ok && label.heading) page.text(label.heading.text, { x: label.heading.x, y: label.heading.baseline, font: label.heading.font, size: label.heading.size });
    renderNonogramGrid(page, result, { x: place.x + (place.width - block) / 2, top: top - labelRoom, cell, mode, font: style.fonts.clue });
  });
  return fit;
}
