import { FILLIN_MIN_LENGTH, FILLIN_SPECS, type FillinSize } from '@lib/puzzles/fillin/limits';
import type { FillinResult } from '@lib/puzzles';
import { fontMetrics, type FontMetrics, type PdfFontId } from './fonts';
import { ANSWER_SHADE, LARGE_PRINT_COMPACT_ANSWER_MIN_FONT_PT } from './guards';
import { centredBaseline, doesntFit, layoutHeading, puzzleHeading, type DoesntFit, type HeadingLayout, type PuzzleMode } from './layout';
import { wrap } from './message-block';
import { sheetGrid, sheetPuzzleLabel, type SheetCount } from './sheet';
import type { Box, DrawSurface } from './surface';
import { measureText } from './text';
import type { ThumbnailOptions } from './wordsearch';

/*
 * A number fill-in page: heading and instruction, then 1, 2, 4 or 6 puzzles in equal cells
 * (sheet.ts). A puzzle is its grid of open squares with the numbers to fit in, listed by
 * length, under it or beside it. The answer page is the same page with the digits in their
 * squares in grey, and no list.
 *
 * Every size comes from the grid size alone (the list is planned for the most numbers that
 * size can have, at its longest): all puzzles of a set look alike, and the check the page
 * runs before making anything is the layout the PDF draws.
 */

export interface FillinStyle {
  fonts: { heading: PdfFontId; label: PdfFontId; list: PdfFontId; group: PdfFontId; hint: PdfFontId; answer: PdfFontId };
  heading: { size: number; minSize: number };
  label: { size: number; minSize: number };
  /** The listed numbers' size. */
  list: { min: number; max: number };
  instruction: number;
  /** A grid square: never under `min`; a list size is first tried with squares of `comfort`. */
  cell: { min: number; comfort: number; max: number };
}

export const FILLIN_STYLES: Record<'standard' | 'largePrint', FillinStyle> = {
  standard: {
    fonts: { heading: 'geist-semibold', label: 'geist-medium', list: 'geist-regular', group: 'geist-semibold', hint: 'geist-regular', answer: 'geist-semibold' },
    heading: { size: 18, minSize: 12 },
    label: { size: 12, minSize: 10 },
    list: { min: 9, max: 13 },
    instruction: 11,
    cell: { min: 16, comfort: 22, max: 30 },
  },
  largePrint: {
    fonts: { heading: 'atkinson-bold', label: 'atkinson-bold', list: 'atkinson-regular', group: 'atkinson-bold', hint: 'atkinson-regular', answer: 'atkinson-bold' },
    heading: { size: 24, minSize: 16 },
    label: { size: 18, minSize: 16 },
    list: { min: 16, max: 18 },
    instruction: 16,
    cell: { min: 27, comfort: 32, max: 38 },
  },
};

export const FILLIN_INSTRUCTION = 'Fit each number into the grid once, across or down.';

/** A digit's size as a share of its square. */
const DIGIT = 0.62;
const LEADING = 1.3;
const LINE_WIDTH = 0.9;

export const fillinGroupTitle = (length: number): string => `${length} digits`;

/** The numbers by length, shortest first, each group in number order. */
export function fillinGroups(result: FillinResult): { length: number; numbers: string[] }[] {
  const lengths = [...new Set(result.entries.map((e) => e.length))].sort((a, b) => a - b);
  return lengths.map((length) => ({ length, numbers: result.entries.filter((e) => e.length === length).map((e) => e.number).sort() }));
}

export interface FillinPageOptions {
  mode: PuzzleMode;
  largePrint: boolean;
  title?: string;
  perPage: SheetCount;
  /** Puzzles in the whole set, and the index of the first on this page. */
  total: number;
  first: number;
  /** Grid side of every puzzle. */
  size: FillinSize;
  /** One of several puzzles on a book page: a small heading and no instruction line. */
  compact?: boolean;
  /** Whether a full answer page follows (default true); a book prints small solutions instead. */
  answerPage?: boolean;
}

interface Arrangement {
  cell: number;
  listSize: number;
  beside: boolean;
  columns: number;
  columnWidth: number;
  columnGap: number;
  /** Lines a column may hold. */
  lines: number;
  /** Between the grid and the list. */
  gap: number;
}

export interface FillinPageLayout {
  heading: HeadingLayout | null;
  instruction: HeadingLayout[];
  /** The puzzles' places, in reading order, and each one's label. */
  cells: Box[];
  labels: (HeadingLayout | null)[];
  /** Where the puzzle starts in each cell (below its label). */
  tops: number[];
  style: FillinStyle;
  size: FillinSize;
  arrangement: Arrangement;
}

export type FillinFit = { ok: true; layout: FillinPageLayout } | DoesntFit;

const digitsWidth = (font: FontMetrics, length: number, size: number) => Math.max(...Array.from('0123456789', (d) => measureText(font, d.repeat(length), size)));

/** The arrangement with the largest squares for a list of this size, or null under `floor`. */
function arrangeAt(style: FillinStyle, size: FillinSize, listSize: number, width: number, height: number, floor: number): Arrangement | null {
  const spec = FILLIN_SPECS[size];
  const columnWidth = Math.ceil(
    Math.max(digitsWidth(fontMetrics(style.fonts.list), spec.maxLength, listSize), measureText(fontMetrics(style.fonts.group), fillinGroupTitle(spec.maxLength), listSize)),
  );
  const columnGap = listSize * 0.75;
  const gap = listSize;
  const groups = spec.maxLength - FILLIN_MIN_LENGTH + 1;
  let best: Arrangement | null = null;
  for (let columns = 1; columns <= 8; columns++) {
    const listWidth = columns * columnWidth + (columns - 1) * columnGap;
    if (listWidth > width) break;
    // Worst case: every number and group title, and a line lost each time a column breaks before a title.
    const lines = Math.ceil((spec.maxNumbers + groups + columns - 1) / columns);
    const listHeight = lines * LEADING * listSize;
    for (const beside of [false, true]) {
      if (beside && listHeight > height) continue;
      const room = beside ? Math.min(width - listWidth - gap, height) : Math.min(width, height - listHeight - gap);
      // A point to spare: the outer lines reach past the squares.
      const cell = Math.min(style.cell.max, Math.floor(((room - 2) / size) * 10) / 10);
      if (cell >= floor && (!best || cell > best.cell)) best = { cell, listSize, beside, columns, columnWidth, columnGap, lines, gap };
    }
  }
  return best;
}

/** The largest list whose squares are comfortable; failing that, the largest with squares still usable. */
function arrange(style: FillinStyle, size: FillinSize, width: number, height: number): Arrangement | null {
  for (const floor of [style.cell.comfort, style.cell.min]) {
    for (let listSize = style.list.max; listSize >= style.list.min; listSize -= 0.5) {
      const found = arrangeAt(style, size, listSize, width, height, floor);
      if (found) return found;
    }
  }
  return null;
}

/** The instruction, centred under the heading, on as many lines as it needs. */
function instructionLines(style: FillinStyle, box: Box, top: number): { lines: HeadingLayout[]; bottom: number } {
  const font = fontMetrics(style.fonts.hint);
  const size = style.instruction;
  const lines = wrap(font, FILLIN_INSTRUCTION.split(' '), size, box.width, ' ').map((text, i) => ({
    text,
    font: style.fonts.hint,
    size,
    x: box.x + (box.width - measureText(font, text, size)) / 2,
    baseline: top - font.ascent * size - i * size * LEADING,
  }));
  return { lines, bottom: top - lines.length * size * LEADING - size };
}

/**
 * Fit check for one page of number fill-ins in `box`: where everything goes, or why it
 * doesn't fit. Needs the grid size, not the puzzles.
 */
export function fitFillinPage(box: Box, options: FillinPageOptions): FillinFit {
  const { mode, largePrint, title, perPage, total, first, size, compact = false, answerPage = true } = options;
  const style = largePrint ? FILLIN_STYLES.largePrint : FILLIN_STYLES.standard;
  const numbered = total > 1;
  const head = (m: PuzzleMode) =>
    layoutHeading(puzzleHeading({ mode: m, ...(title && { title }), ...(perPage === 1 && numbered && { puzzleNumber: first + 1 }) }), box, {
      font: style.fonts.heading,
      ...(compact ? style.label : style.heading),
    });
  const puzzle = head('puzzle');
  if (!puzzle.ok) return puzzle;
  const answer = answerPage ? head('answer') : puzzle;
  if (!answer.ok) return answer;
  // Both pages start below the lower of the two headings, so the answers sit where the squares do.
  const below = Math.min(puzzle.top, answer.top);
  const instruction = compact ? { lines: [], bottom: below } : instructionLines(style, box, below);
  const area = { x: box.x, y: box.y, width: box.width, height: instruction.bottom - box.y };
  const labelRoom = perPage > 1 && numbered ? 2 * style.label.size : 0;
  const cells = perPage === 1 ? [area] : sheetGrid(area, { count: perPage, largePrint, labelRoom, columns: perPage === 2 ? 1 : 2 });
  const arrangement = arrange(style, size, cells[0]!.width, cells[0]!.height - labelRoom);
  if (!arrangement) return doesntFit(`A ${size} × ${size} grid and its numbers don’t fit this page.`);
  const labelFont = fontMetrics(style.fonts.label);
  const labels = cells.map((cell, i): HeadingLayout | null => {
    if (!labelRoom) return null;
    const text = sheetPuzzleLabel(first + i);
    const s = style.label.size;
    return { text, font: style.fonts.label, size: s, x: cell.x + (cell.width - measureText(labelFont, text, s)) / 2, baseline: cell.y + cell.height - labelFont.ascent * s };
  });
  return {
    ok: true,
    layout: { heading: (mode === 'answer' ? answer : puzzle).heading, instruction: mode === 'answer' ? [] : instruction.lines, cells, labels, tops: cells.map((cell) => cell.y + cell.height - labelRoom), style, size, arrangement },
  };
}

export interface FillinThumbnailStyle {
  fonts: { label: PdfFontId; answer: PdfFontId };
  label: { size: number; minSize: number };
  /** The smallest digit, and the largest square. */
  minDigit: number;
  maxCell: number;
}

const THUMBNAIL: Record<'standard' | 'largePrint' | 'largePrintCompact', FillinThumbnailStyle> = {
  standard: { fonts: { label: 'geist-medium', answer: 'geist-semibold' }, label: { size: 9, minSize: 7 }, minDigit: 7, maxCell: 24 },
  largePrint: { fonts: { label: 'atkinson-bold', answer: 'atkinson-bold' }, label: { size: 16, minSize: 16 }, minDigit: 16, maxCell: 40 },
  /** Large print with compact answers: the digits may go down to 12 pt, as in the other answer grids. */
  largePrintCompact: { fonts: { label: 'atkinson-bold', answer: 'atkinson-bold' }, label: { size: 16, minSize: 16 }, minDigit: LARGE_PRINT_COMPACT_ANSWER_MIN_FONT_PT, maxCell: 40 },
};

export interface FillinThumbnailLayout {
  style: FillinThumbnailStyle;
  heading: HeadingLayout | null;
  /** The whole `size` × `size` area's left and top edge, and its square. */
  x: number;
  top: number;
  cell: number;
}

export type FillinThumbnailFit = { ok: true; layout: FillinThumbnailLayout } | DoesntFit;

/** A solution thumbnail: the label, then the filled grid right under it. */
export function fitFillinThumbnail(box: Box, size: FillinSize, { label, largePrint = false, largePrintAnswers = 'full' }: ThumbnailOptions): FillinThumbnailFit {
  const style = !largePrint ? THUMBNAIL.standard : largePrintAnswers === 'compact' ? THUMBNAIL.largePrintCompact : THUMBNAIL.largePrint;
  const head = layoutHeading(label, box, { font: style.fonts.label, ...style.label });
  if (!head.ok) return head;
  // A point to spare, as on the puzzle pages: the outer lines reach past the squares.
  const cell = Math.min(style.maxCell, (box.width - 2) / size, (head.top - box.y - 2) / size);
  if (!(cell * DIGIT >= style.minDigit)) return doesntFit(`This ${size} × ${size} fill-in doesn’t fit${largePrint ? ' in large print' : ''}. Put fewer solutions on each page or choose a larger trim size.`);
  return { ok: true, layout: { style, heading: head.heading, x: box.x + (box.width - size * cell) / 2, top: head.top - 1, cell } };
}

export function drawFillinThumbnail(page: DrawSurface, box: Box, result: FillinResult, options: ThumbnailOptions): FillinThumbnailFit {
  const fit = fitFillinThumbnail(box, result.settings.size, options);
  if (!fit.ok) return fit;
  const { heading, style, x, top, cell } = fit.layout;
  if (heading) page.text(heading.text, { x: heading.x, y: heading.baseline, font: heading.font, size: heading.size });
  renderFillinGrid(page, result, { x, top, cell, mode: 'answer', font: style.fonts.answer });
  return fit;
}

/** The open squares of a grid whose whole `size` × `size` area has its top left at (x, top), centred on the squares in use. */
export function renderFillinGrid(page: DrawSurface, result: { rows: readonly string[]; settings: { size: number } }, { x, top, cell, mode, font }: { x: number; top: number; cell: number; mode: PuzzleMode; font: PdfFontId }): void {
  const size = result.settings.size;
  const open = result.rows.flatMap((row, r) => [...row].map((digit, c) => ({ digit, r, c }))).filter((s) => s.digit !== '.');
  const middle = (at: number[]) => ((size - 1) - Math.max(...at) - Math.min(...at)) / 2;
  const dr = middle(open.map((s) => s.r));
  const dc = middle(open.map((s) => s.c));
  for (const { digit, r, c } of open) {
    const left = x + (c + dc) * cell;
    const bottom = top - (r + dr + 1) * cell;
    page.rect({ x: left, y: bottom, width: cell, height: cell }, { stroke: { width: LINE_WIDTH } });
    if (mode === 'answer') {
      const digitSize = cell * DIGIT;
      page.text(digit, { x: left + (cell - measureText(fontMetrics(font), digit, digitSize)) / 2, y: centredBaseline(font, digitSize, bottom + cell / 2), font, size: digitSize, shade: ANSWER_SHADE, role: 'answer' });
    }
  }
}

/** Draws one page: up to `perPage` puzzles into their places, in puzzle or answer mode. */
export function renderFillinPage(page: DrawSurface, layout: FillinPageLayout, results: readonly FillinResult[], mode: PuzzleMode): void {
  const { heading, instruction, cells, labels, tops, style, size, arrangement: a } = layout;
  for (const line of [heading, ...instruction]) if (line) page.text(line.text, { x: line.x, y: line.baseline, font: line.font, size: line.size });
  const gridSide = size * a.cell;
  const leading = LEADING * a.listSize;

  results.forEach((result, k) => {
    const place = cells[k]!;
    const label = labels[k];
    if (label) page.text(label.text, { x: label.x, y: label.baseline, font: label.font, size: label.size });
    const items = fillinGroups(result).flatMap((group) => [{ text: fillinGroupTitle(group.length), title: true }, ...group.numbers.map((text) => ({ text, title: false }))]);

    // Columns as even as the numbers allow, never taller than planned; no title at the foot of one.
    const flow = (lines: number) => {
      const columns: (typeof items)[] = [[]];
      for (const item of items) {
        let column = columns.at(-1)!;
        if (column.length >= lines || (item.title && column.length >= lines - 1)) columns.push((column = []));
        column.push(item);
      }
      return columns;
    };
    let lines = Math.max(2, Math.ceil(items.length / a.columns));
    while (lines < a.lines && flow(lines).length > a.columns) lines++;
    const columns = flow(lines);

    const listWidth = columns.length * a.columnWidth + (columns.length - 1) * a.columnGap;
    const listHeight = Math.max(...columns.map((c) => c.length)) * leading;
    const blockWidth = a.beside ? gridSide + a.gap + listWidth : Math.max(gridSide, listWidth);
    // Centred by the planned height, so every puzzle of a set sits at the same place.
    const planned = a.beside ? Math.max(gridSide, a.lines * leading) : gridSide + a.gap + a.lines * leading;
    const top = tops[k]! - Math.max(0, (tops[k]! - place.y - planned) / 2);
    const left = place.x + (place.width - blockWidth) / 2;
    renderFillinGrid(page, result, { x: a.beside ? left : left + (blockWidth - gridSide) / 2, top, cell: a.cell, mode, font: style.fonts.answer });
    if (mode === 'answer') return;

    const listLeft = a.beside ? left + gridSide + a.gap : left + (blockWidth - listWidth) / 2;
    const listTop = a.beside ? top - Math.max(0, (gridSide - listHeight) / 2) : top - gridSide - a.gap;
    columns.forEach((column, c) => {
      column.forEach((item, i) => {
        page.text(item.text, {
          x: listLeft + c * (a.columnWidth + a.columnGap),
          y: listTop - fontMetrics(style.fonts.list).ascent * a.listSize - i * leading,
          font: item.title ? style.fonts.group : style.fonts.list,
          size: a.listSize,
        });
      });
    });
  });
}

/** A set of fill-ins as the maker and the PDF draw it. */
export interface FillinSet {
  results: readonly FillinResult[];
  perPage: SheetCount;
  largePrint: boolean;
  title?: string | undefined;
}

/** Draws page `sheet` (from 0) of the set into `box`, in puzzle or answer mode; nothing when it doesn't fit. */
export function drawFillinSheet(page: DrawSurface, box: Box, { results, perPage, largePrint, title }: FillinSet, mode: PuzzleMode, sheet: number): FillinFit {
  const size = results[0]!.settings.size;
  if (results.some((r) => r.settings.size !== size)) throw new Error('The puzzles of one set must share a grid size.');
  const first = sheet * perPage;
  const fit = fitFillinPage(box, { mode, largePrint, ...(title && { title }), perPage, total: results.length, first, size });
  if (fit.ok) renderFillinPage(page, fit.layout, results.slice(first, first + perPage), mode);
  return fit;
}
