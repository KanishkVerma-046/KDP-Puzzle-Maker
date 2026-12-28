import type { ClueMap } from '@lib/clues';
import { normalizeWord } from '@lib/puzzles/wordsearch/normalize';
import type { ScrambleResult } from '@lib/puzzles';
import { fontMetrics, type FontMetrics, type PdfFontId } from './fonts';
import { ANSWER_SHADE, type LargePrintAnswers } from './guards';
import { doesntFit, layoutHeading, puzzleHeading, type DoesntFit, type HeadingLayout, type PuzzleMode } from './layout';
import { wrap } from './message-block';
import { sheetGrid, sheetPuzzleLabel, type SheetCount } from './sheet';
import type { Box, DrawSurface } from './surface';
import { measureText } from './text';

/*
 * A word scramble page: heading and instruction, then 1, 2, 4 or 6 puzzles in equal cells
 * (sheet.ts). A puzzle is a numbered list: the scrambled letters, spaced, with a line to
 * write the word on (beside them, or under them where the cell is narrow) and, if asked
 * for, a hint below. The answer page is the same page with each word on its line in grey.
 *
 * Every size comes from the whole word list, not from the words a puzzle happens to get
 * (letters in another order are as wide, so the fit check needs no puzzles): all puzzles of
 * a set look alike, and the check the page runs is the layout the PDF draws.
 */

export type ScrambleHint = 'none' | 'letter' | 'clue';

/** A word of the list: its letters, the word as typed, and its hint ('' for none). */
export interface ScramblePoolWord {
  word: string;
  display: string;
  hint: string;
}

export const scrambleHint = (mode: ScrambleHint, word: string, clues?: ClueMap): string =>
  mode === 'letter' ? `Starts with ${word[0]}` : mode === 'clue' ? (clues?.[word] ?? '') : '';

/** The pool of a list (words the engine accepts), with each word's hint. */
export const scramblePool = (words: readonly string[], hint: ScrambleHint, clues?: ClueMap): ScramblePoolWord[] =>
  words.map((typed) => {
    const { word, display } = normalizeWord(typed);
    return { word, display, hint: scrambleHint(hint, word, clues) };
  });

export interface ScrambleStyle {
  fonts: { heading: PdfFontId; label: PdfFontId; letters: PdfFontId; hint: PdfFontId; answer: PdfFontId };
  heading: { size: number; minSize: number };
  label: { size: number; minSize: number };
  /** The letters' size: the largest of this range that fits. */
  size: { min: number; max: number };
  /** Instruction and hints: a share of the letters' size, never under `min`. */
  small: { share: number; min: number };
}

export const SCRAMBLE_STYLES: Record<'standard' | 'largePrint', ScrambleStyle> = {
  standard: {
    fonts: { heading: 'geist-semibold', label: 'geist-medium', letters: 'geist-medium', hint: 'geist-regular', answer: 'geist-semibold' },
    heading: { size: 18, minSize: 12 },
    label: { size: 12, minSize: 10 },
    size: { min: 10, max: 18 },
    small: { share: 0.75, min: 9 },
  },
  largePrint: {
    fonts: { heading: 'atkinson-bold', label: 'atkinson-bold', letters: 'atkinson-bold', hint: 'atkinson-regular', answer: 'atkinson-bold' },
    heading: { size: 24, minSize: 16 },
    label: { size: 18, minSize: 16 },
    size: { min: 16, max: 22 },
    small: { share: 0.8, min: 16 },
  },
};

export const SCRAMBLE_INSTRUCTION = 'Unscramble each set of letters.';

export interface ScramblePageOptions {
  mode: PuzzleMode;
  largePrint: boolean;
  title?: string;
  perPage: SheetCount;
  /** Puzzles in the whole set, and the index of the first on this page. */
  total: number;
  first: number;
  /** Words in each puzzle. */
  count: number;
  answerLines: boolean;
  /** Whether an answer page is made; absent is yes. */
  answerPage?: boolean | undefined;
  /** One of several puzzles on a book page: a small heading and no instruction line. */
  compact?: boolean;
  /**
   * With no answer lines, a puzzle page's hint sits right under its letters, the room to
   * write below it. A book's answers are listed apart, so its puzzle pages need no mirror.
   */
  hintByLetters?: boolean;
}

interface Arrangement {
  size: number;
  smallSize: number;
  columns: number;
  stacked: boolean;
  numberWidth: number;
  scrambleWidth: number;
  lineWidth: number;
  columnWidth: number;
  columnGap: number;
  /** A column's list, from the numbers to the end of its widest part: centred in the column. */
  contentWidth: number;
}

export interface ScramblePageLayout {
  heading: HeadingLayout | null;
  instruction: HeadingLayout[];
  /** The puzzles' places, in reading order, and each one's label. */
  cells: Box[];
  labels: (HeadingLayout | null)[];
  /** Where the lists start in each cell (below its label). */
  tops: number[];
  style: ScrambleStyle;
  arrangement: Arrangement;
  answerLines: boolean;
  hintByLetters: boolean;
}

export type ScrambleFit = { ok: true; layout: ScramblePageLayout } | DoesntFit;

const spaced = (letters: string): string => [...letters].join(' ');
export const scrambleAnswer = (display: string): string => display.toUpperCase();

/* Heights, as shares of the letters' size. */
const WRITE_ROW = 1.7;
const LETTER_ROW = 1.35;
const HINT_LEADING = 1.3;
const BETWEEN = 0.2;
/** Room a hand needs for one letter. */
const HAND = 0.8;

const hintLines = (font: FontMetrics, hint: string, size: number, width: number) => (hint ? wrap(font, hint.split(' '), size, width, ' ') : []);

const entryHeight = (a: Pick<Arrangement, 'size' | 'smallSize' | 'stacked'>, lines: number) =>
  ((a.stacked ? LETTER_ROW : 0) + WRITE_ROW + BETWEEN) * a.size + lines * HINT_LEADING * a.smallSize;

/** The largest letters, and then the fewest columns, that hold `count` words of the pool in a list this big. */
/** `bare`: nothing is ever written beside the letters, so centring leaves no room for it. */
function arrange(style: ScrambleStyle, pool: readonly ScramblePoolWord[], count: number, width: number, height: number, bare: boolean): Arrangement | null {
  const letters = fontMetrics(style.fonts.letters);
  const answer = fontMetrics(style.fonts.answer);
  const hintFont = fontMetrics(style.fonts.hint);
  for (let size = style.size.max; size >= style.size.min; size -= 0.5) {
    const smallSize = Math.max(style.small.min, Math.round(size * style.small.share * 2) / 2);
    const scrambleWidth = Math.max(...pool.map((w) => measureText(letters, spaced(w.word), size)));
    const answerWidth = Math.max(...pool.map((w) => Math.max(measureText(answer, scrambleAnswer(w.display), size), w.word.length * HAND * size))) + size * 0.5;
    const numberWidth = measureText(letters, `${count}. `, size);
    const columnGap = size * 2;
    for (const stacked of [false, true]) {
      for (const columns of count > 1 ? [1, 2] : [1]) {
        const columnWidth = (width - (columns - 1) * columnGap) / columns;
        // A point to spare: a line's stroke reaches past its end.
        const rest = (stacked ? columnWidth - numberWidth : columnWidth - numberWidth - scrambleWidth - size) - 1;
        if (answerWidth > rest || numberWidth + scrambleWidth > columnWidth) continue;
        const rows = Math.ceil(count / columns);
        const hints = pool.map((w) => hintLines(hintFont, w.hint, smallSize, columnWidth - numberWidth));
        const heights = hints.map((lines) => entryHeight({ size, smallSize, stacked }, lines.length)).sort((a, b) => b - a);
        // Whatever words a puzzle gets, a column is no taller than the list's tallest entries.
        if (heights.slice(0, rows).reduce((sum, h) => sum + h, 0) > height) continue;
        const lineWidth = Math.min(rest, Math.max(answerWidth * 1.6, 12 * size));
        const widest = Math.max(
          bare ? scrambleWidth : stacked ? Math.max(scrambleWidth, lineWidth) : scrambleWidth + size + lineWidth,
          ...hints.flat().map((line) => measureText(hintFont, line, smallSize)),
        );
        return { size, smallSize, columns, stacked, numberWidth, scrambleWidth, lineWidth, columnWidth, columnGap, contentWidth: numberWidth + widest };
      }
    }
  }
  return null;
}

/** The instruction, centred under the heading, on as many lines as it needs. */
function instructionLines(style: ScrambleStyle, box: Box, top: number): { lines: HeadingLayout[]; bottom: number } {
  const font = fontMetrics(style.fonts.hint);
  const size = Math.max(style.small.min, style.label.size);
  const lines = wrap(font, SCRAMBLE_INSTRUCTION.split(' '), size, box.width, ' ').map((text, i) => ({
    text,
    font: style.fonts.hint,
    size,
    x: box.x + (box.width - measureText(font, text, size)) / 2,
    baseline: top - font.ascent * size - i * size * HINT_LEADING,
  }));
  return { lines, bottom: top - lines.length * size * HINT_LEADING - size };
}

/**
 * Fit check for one page of word scrambles in `box`: where everything goes, or why it
 * doesn't fit. Needs the word list, not the puzzles.
 */
export function fitScramblePage(box: Box, pool: readonly ScramblePoolWord[], options: ScramblePageOptions): ScrambleFit {
  const { mode, largePrint, title, perPage, total, first, count, answerLines, answerPage = true, compact = false, hintByLetters = false } = options;
  const style = largePrint ? SCRAMBLE_STYLES.largePrint : SCRAMBLE_STYLES.standard;
  const numbered = total > 1;
  const head = (m: PuzzleMode) =>
    layoutHeading(
      puzzleHeading({ mode: m, ...(title && { title }), ...(perPage === 1 && numbered && { puzzleNumber: first + 1 }) }),
      box,
      { font: style.fonts.heading, ...(compact ? style.label : style.heading) },
    );
  const puzzle = head('puzzle');
  if (!puzzle.ok) return puzzle;
  const answer = head('answer');
  if (!answer.ok) return answer;
  // Both pages start below the lower of the two headings, so the answers sit where the letters do.
  const below = Math.min(puzzle.top, answer.top);
  const instruction = compact ? { lines: [], bottom: below } : instructionLines(style, box, below);
  const area = { x: box.x, y: box.y, width: box.width, height: instruction.bottom - box.y };
  const labelRoom = perPage > 1 && numbered ? 2 * style.label.size : 0;
  const cells = perPage === 1 ? [area] : sheetGrid(area, { count: perPage, largePrint, labelRoom, columns: perPage === 2 ? 1 : 2 });
  const arrangement = arrange(style, pool, count, cells[0]!.width, cells[0]!.height - labelRoom, mode === 'puzzle' && !answerLines && !answerPage);
  if (!arrangement) return doesntFit(`These words don’t fit this page with letters of ${style.size.min} pt or more.`);
  const labelFont = fontMetrics(style.fonts.label);
  const labels = cells.map((cell, i): HeadingLayout | null => {
    if (!labelRoom) return null;
    const text = sheetPuzzleLabel(first + i);
    const size = style.label.size;
    return { text, font: style.fonts.label, size, x: cell.x + (cell.width - measureText(labelFont, text, size)) / 2, baseline: cell.y + cell.height - labelFont.ascent * size };
  });
  return {
    ok: true,
    layout: {
      heading: (mode === 'answer' ? answer : puzzle).heading,
      instruction: mode === 'answer' ? [] : instruction.lines,
      cells,
      labels,
      tops: cells.map((cell) => cell.y + cell.height - labelRoom),
      style,
      arrangement,
      answerLines,
      hintByLetters,
    },
  };
}

/** Draws one page: up to `perPage` puzzles into their places, in puzzle or answer mode. */
export function renderScramblePage(page: DrawSurface, layout: ScramblePageLayout, results: readonly ScrambleResult[], pool: readonly ScramblePoolWord[], mode: PuzzleMode): void {
  const { heading, instruction, cells, labels, tops, style, arrangement: a, answerLines } = layout;
  for (const line of [heading, ...instruction]) if (line) page.text(line.text, { x: line.x, y: line.baseline, font: line.font, size: line.size });
  const letters = fontMetrics(style.fonts.letters);
  const hintFont = fontMetrics(style.fonts.hint);
  const hints = new Map(pool.map((w) => [w.word, w.hint]));

  results.forEach((result, k) => {
    const cell = cells[k]!;
    const label = labels[k];
    if (label) page.text(label.text, { x: label.x, y: label.baseline, font: label.font, size: label.size });
    const rows = Math.ceil(result.entries.length / a.columns);
    const wrapped = result.entries.map((e) => hintLines(hintFont, hints.get(e.word) ?? '', a.smallSize, a.columnWidth - a.numberWidth));
    const heights = wrapped.map((lines) => entryHeight(a, lines.length));
    const tallest = Math.max(...Array.from({ length: a.columns }, (_, c) => heights.slice(c * rows, (c + 1) * rows).reduce((sum, h) => sum + h, 0)));
    // Spare height goes between the words, up to a comfortable line.
    const spare = Math.min(1.6 * a.size, Math.max(0, (tops[k]! - cell.y - tallest) / rows));
    let y = tops[k]!;
    result.entries.forEach((entry, i) => {
      const column = Math.floor(i / rows);
      if (i % rows === 0) y = tops[k]!;
      const left = cell.x + column * (a.columnWidth + a.columnGap) + Math.max(0, (a.columnWidth - a.contentWidth) / 2);
      const x = left + a.numberWidth;
      const first = y - 1.15 * a.size;
      const write = a.stacked ? first - LETTER_ROW * a.size : first;
      const number = `${i + 1}.`;
      page.text(number, { x: x - measureText(letters, `${number} `, a.size), y: first, font: style.fonts.letters, size: a.size });
      page.text(spaced(entry.scrambled), { x, y: first, font: style.fonts.letters, size: a.size });
      const line = a.stacked ? x : x + a.scrambleWidth + a.size;
      if (answerLines) page.line({ x: line, y: write - 0.2 * a.size }, { x: line + a.lineWidth, y: write - 0.2 * a.size }, { width: 0.75 });
      if (mode === 'answer') {
        page.text(scrambleAnswer(entry.display), { x: line + 0.25 * a.size, y: write, font: style.fonts.answer, size: a.size, shade: ANSWER_SHADE, role: 'answer' });
      }
      let hint = (layout.hintByLetters && mode === 'puzzle' && !answerLines ? first : write) - 0.2 * a.size - HINT_LEADING * a.smallSize;
      for (const text of wrapped[i]!) {
        page.text(text, { x, y: hint, font: style.fonts.hint, size: a.smallSize });
        hint -= HINT_LEADING * a.smallSize;
      }
      y -= heights[i]! + spare;
    });
  });
}

/** A set of scrambles as the maker and the PDF draw it. */
export interface ScrambleSet {
  results: readonly ScrambleResult[];
  perPage: SheetCount;
  hint: ScrambleHint;
  /** By grid form, with the clue hint. */
  clues?: ClueMap | undefined;
  answerLines: boolean;
  answerPage?: boolean | undefined;
  largePrint: boolean;
  title?: string | undefined;
}

/** Pages of puzzles (and, again, of answers) a set of this many puzzles takes. */
export const scrambleSheets = (puzzles: number, perPage: SheetCount): number => Math.ceil(puzzles / perPage);

/** Draws page `sheet` (from 0) of the set into `box`, in puzzle or answer mode; nothing when it doesn't fit. */
export function drawScrambleSheet(page: DrawSurface, box: Box, { results, perPage, hint, clues, answerLines, answerPage, largePrint, title }: ScrambleSet, mode: PuzzleMode, sheet: number): ScrambleFit {
  const { words, count } = results[0]!.settings;
  const pool = scramblePool(words, hint, clues);
  const first = sheet * perPage;
  const fit = fitScramblePage(box, pool, { mode, largePrint, ...(title && { title }), perPage, total: results.length, first, count, answerLines, answerPage });
  if (fit.ok) renderScramblePage(page, fit.layout, results.slice(first, first + perPage), pool, mode);
  return fit;
}

/*
 * The book builder's answer thumbnail: the label, then the words in the order of their
 * numbers, in up to three columns. Sized from the whole list, like the puzzle, so the fit
 * check needs no puzzle.
 */

export interface ScrambleThumbnailSpec {
  /** The whole list, as typed. */
  words: readonly string[];
  /** Words in each puzzle. */
  count: number;
}

const THUMBNAIL = {
  standard: { label: 'geist-medium', word: 'geist-semibold', heading: { size: 9, minSize: 7 }, size: { min: 7, max: 11 } },
  largePrint: { label: 'atkinson-bold', word: 'atkinson-bold', heading: { size: 16, minSize: 16 }, size: { min: 16, max: 18 } },
  // These are word lists, not grids: compact answers keep to the large-print minimum, only smaller.
  largePrintCompact: { label: 'atkinson-bold', word: 'atkinson-bold', heading: { size: 16, minSize: 16 }, size: { min: 16, max: 16 } },
} as const;

export interface ScrambleThumbnailLayout {
  heading: HeadingLayout | null;
  font: PdfFontId;
  size: number;
  columns: number;
  rows: number;
  left: number;
  top: number;
  numberWidth: number;
  columnWidth: number;
}

export type ScrambleThumbnailFit = { ok: true; layout: ScrambleThumbnailLayout } | DoesntFit;

const THUMBNAIL_LEADING = 1.3;

export function fitScrambleThumbnail(
  box: Box,
  { words, count }: ScrambleThumbnailSpec,
  { label, largePrint = false, largePrintAnswers = 'full' }: { label?: string; largePrint?: boolean; largePrintAnswers?: LargePrintAnswers },
): ScrambleThumbnailFit {
  const style = !largePrint ? THUMBNAIL.standard : largePrintAnswers === 'compact' ? THUMBNAIL.largePrintCompact : THUMBNAIL.largePrint;
  const head = layoutHeading(label ?? null, box, { font: style.label, ...style.heading });
  if (!head.ok) return head;
  const font = fontMetrics(style.word);
  const answers = words.map((word) => scrambleAnswer(normalizeWord(word).display));
  const height = head.top - box.y;
  for (let size = style.size.max; size >= style.size.min; size -= 0.5) {
    const numberWidth = measureText(font, `${count}. `, size);
    const content = numberWidth + Math.max(0, ...answers.map((answer) => measureText(font, answer, size)));
    for (const columns of [1, 2, 3]) {
      const rows = Math.ceil(count / columns);
      const gap = size;
      // A point to spare, so no glyph reaches past the box.
      if (columns > count || columns * content + (columns - 1) * gap > box.width - 1 || rows * THUMBNAIL_LEADING * size > height) continue;
      const left = box.x + (box.width - columns * content - (columns - 1) * gap) / 2;
      return { ok: true, layout: { heading: head.heading, font: style.word, size, columns, rows, left, top: head.top, numberWidth, columnWidth: content + gap } };
    }
  }
  const print = largePrint ? ' in large print' : '';
  return doesntFit(`These answers don’t fit${print} with letters of ${style.size.min} pt or more. Put fewer solutions on each page, fewer words in each puzzle or choose a larger trim size.`);
}

export function drawScrambleThumbnail(page: DrawSurface, box: Box, result: ScrambleResult, options: Parameters<typeof fitScrambleThumbnail>[2]): ScrambleThumbnailFit {
  const { words, count } = result.settings;
  const fit = fitScrambleThumbnail(box, { words, count }, options);
  if (!fit.ok) return fit;
  const { heading, font, size, rows, left, top, numberWidth, columnWidth } = fit.layout;
  if (heading) page.text(heading.text, { x: heading.x, y: heading.baseline, font: heading.font, size: heading.size });
  const metrics = fontMetrics(font);
  result.entries.forEach((entry, i) => {
    const x = left + Math.floor(i / rows) * columnWidth + numberWidth;
    const y = top - size - (i % rows) * THUMBNAIL_LEADING * size;
    const number = `${i + 1}.`;
    page.text(number, { x: x - measureText(metrics, `${number} `, size), y, font, size });
    page.text(scrambleAnswer(entry.display), { x, y, font, size, shade: ANSWER_SHADE, role: 'answer' });
  });
  return fit;
}
