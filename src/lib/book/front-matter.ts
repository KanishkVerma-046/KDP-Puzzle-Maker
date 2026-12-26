import { site } from '@config/site';
import { withUnit } from '@lib/kdp';
import {
  fitMaze,
  fitTextInBox,
  fitWordSearch,
  fontMetrics,
  layoutHeading,
  measureText,
  PDF_CHARSET,
  SHADES,
  SUDOKU_STYLES,
  wrapText,
  type Box,
  type HeadingLayout,
  type HeadingStyle,
  type MazeLayout,
  type PdfFontId,
  type Point,
  type Shade,
  type WordSearchAnswerStyle,
  type WordSearchLayout,
} from '@lib/pdf/fit';
import type { SudokuGridSize } from '@lib/puzzles';
import { MAZE_MIN_CELL_IN } from '@lib/puzzles/maze/presets';
import type { PuzzleKind } from '@lib/workers/protocol';
import { howToPlayCopy, MAZE_EXAMPLE, SUDOKU_BOX_EXAMPLES, type SudokuBoxExample } from './examples';
import { copyrightParagraphs, typeName, type BookSpec } from './spec';

/*
 * The book's own pages, laid out in PDF points from the font metrics alone (no fonts, no
 * pdf-lib): title, copyright, "This book belongs to", how-to-play with a worked example,
 * notes pages and the solutions heading. layoutBook runs these for its issues; the
 * renderer draws exactly what they return. Text that can't fit at its smallest size is a
 * problem naming the spec field, never an overflow. Rules in docs/book.md.
 */

interface TextStyle {
  font: PdfFontId;
  size: number;
  /** Baseline to baseline, as a multiple of the size. */
  leading: number;
}

interface ShrinkingStyle extends TextStyle {
  minSize: number;
  maxLines: number;
}

interface FrontMatterStyle {
  title: ShrinkingStyle;
  subtitle: ShrinkingStyle;
  author: ShrinkingStyle;
  /** Belongs-to, how-to-play and notes headings. */
  heading: HeadingStyle;
  /** The solutions heading: the puzzle pages' heading size. */
  solutions: HeadingStyle;
  /** How-to-play text, and the longest line it may run to. */
  body: TextStyle & { measure: number };
  /** The copyright page. */
  small: TextStyle;
  /** The belongs-to writing line. */
  rule: number;
  /** Notes pages' writing lines: spacing, weight and shade. */
  notes: { gap: number; width: number; shade: Shade };
  /** The how-to-play example's square: largest side, and the smallest worth drawing. */
  figure: { max: number; min: number };
}

const STANDARD: FrontMatterStyle = {
  title: { font: 'geist-semibold', size: 36, minSize: 20, maxLines: 5, leading: 1.15 },
  subtitle: { font: 'geist-regular', size: 18, minSize: 12, maxLines: 5, leading: 1.3 },
  author: { font: 'geist-medium', size: 16, minSize: 11, maxLines: 3, leading: 1.3 },
  heading: { font: 'geist-semibold', size: 24, minSize: 16 },
  solutions: { font: 'geist-semibold', size: 18, minSize: 12 },
  body: { font: 'geist-regular', size: 11, leading: 1.45, measure: 360 },
  small: { font: 'geist-regular', size: 9, leading: 1.45 },
  rule: 1,
  notes: { gap: 24, width: 0.75, shade: SHADES.mid },
  figure: { max: 180, min: 96 },
};

/** Atkinson Hyperlegible, every text item at 16 pt or more. */
const LARGE_PRINT: FrontMatterStyle = {
  title: { font: 'atkinson-bold', size: 40, minSize: 24, maxLines: 5, leading: 1.15 },
  subtitle: { font: 'atkinson-regular', size: 24, minSize: 16, maxLines: 5, leading: 1.3 },
  author: { font: 'atkinson-regular', size: 22, minSize: 16, maxLines: 3, leading: 1.3 },
  heading: { font: 'atkinson-bold', size: 28, minSize: 20 },
  solutions: { font: 'atkinson-bold', size: 24, minSize: 16 },
  body: { font: 'atkinson-regular', size: 18, leading: 1.4, measure: 432 },
  small: { font: 'atkinson-regular', size: 16, leading: 1.35 },
  rule: 1.25,
  notes: { gap: 36, width: 0.75, shade: SHADES.mid },
  figure: { max: 252, min: 144 },
};

export const FRONT_MATTER_STYLES = { standard: STANDARD, largePrint: LARGE_PRINT } as const;
const styleFor = (largePrint: boolean) => (largePrint ? LARGE_PRINT : STANDARD);

/** Fixed page text (not seller copy). */
export const PAGE_HEADINGS = { belongsTo: 'This book belongs to', notes: 'Notes', solutions: 'Solutions' } as const;

/** The copyright page's optional credit line. */
export const copyrightCreditText = (): string => `Puzzles created with ${site.name} (${new URL(site.url).host})`;

/** One line of text, left end of its baseline at (x, baseline). */
export interface PlacedText {
  text: string;
  font: PdfFontId;
  size: number;
  x: number;
  baseline: number;
  /** The credit line (exempt from the large-print minimum, as in the makers). */
  role?: 'credit';
}

export interface PlacedRule {
  from: Point;
  to: Point;
  width: number;
  shade: Shade;
}

/** One sudoku box (3 × 3 cells, or 2 × 3 and 2 × 2 for the small grids): the how-to-play example. */
export interface SudokuBoxLayout {
  /** The box drawn: its shape, digits and answer. */
  example: SudokuBoxExample;
  grid: Box;
  cell: number;
  digitSize: number;
  thin: number;
  thick: number;
  fonts: { givens: PdfFontId; answers: PdfFontId };
}

/** A how-to-play example, laid out by its puzzle's own fit check. */
export type ExampleFigure =
  | { type: 'wordsearch'; layout: WordSearchLayout; answerStyle: WordSearchAnswerStyle }
  | { type: 'sudoku'; layout: SudokuBoxLayout }
  | { type: 'maze'; layout: MazeLayout };

export interface PageDrawing {
  texts: PlacedText[];
  rules: PlacedRule[];
  figure: ExampleFigure | null;
  /** The page's one-line heading (a member of `texts`), for a page style's marks. */
  heading?: PlacedText;
}

/** Why a page can't be laid out: the spec field to change and a plain-English message. */
export interface PageProblem {
  ok: false;
  path: string;
  error: string;
}

export type PageDrawingResult = ({ ok: true } & PageDrawing) | PageProblem;

const problem = (path: string, error: string): PageProblem => ({ ok: false, path, error });

/** The first character of `text` that the PDF fonts can't print (PDF_CHARSET), or null. Line breaks are fine. */
export function unsupportedCharacter(text: string): string | null {
  for (const ch of text) if (ch !== '\n' && ch !== '\r' && !PDF_CHARSET.includes(ch)) return ch;
  return null;
}

interface Block {
  lines: string[];
  font: PdfFontId;
  size: number;
  lineHeight: number;
}

/** Wraps `text` at the largest size from the style's down to its minimum (0.5 pt steps) that keeps to its lines. */
function shrinkToFit(text: string, style: ShrinkingStyle, width: number): Block | null {
  const font = fontMetrics(style.font);
  for (let size = style.size; size >= style.minSize - 1e-9; size -= 0.5) {
    const wrap = wrapText(font, text, { size, width });
    if (wrap.ok && wrap.lines.length <= style.maxLines) return { lines: wrap.lines, font: style.font, size, lineHeight: size * style.leading };
  }
  return null;
}

/** Ascent of the first line to descent of the last. */
function blockHeight({ lines, font, size, lineHeight }: Block): number {
  const m = fontMetrics(font);
  return (m.ascent - m.descent) * size + (lines.length - 1) * lineHeight;
}

/** A block's lines centred across `box`, the first on `baseline`. */
function centredLines({ lines, font, size, lineHeight }: Block, box: Box, baseline: number): PlacedText[] {
  const m = fontMetrics(font);
  return lines.map((text, i) => ({ text, font, size, x: box.x + (box.width - measureText(m, text, size)) / 2, baseline: baseline - i * lineHeight }));
}

const headingText = (h: HeadingLayout): PlacedText => ({ text: h.text, font: h.font, size: h.size, x: h.x, baseline: h.baseline });

/** Where the title block starts, down from the top of the box, and where the author ends, up from its foot. */
const TITLE_TOP = 0.2;
const AUTHOR_BOTTOM = 0.08;

/**
 * Title page: title, subtitle and author centred, the title block a fifth of the way down
 * and the author near the foot. Long text wraps and shrinks to the style's minimum.
 */
export function layoutTitlePage(spec: Pick<BookSpec, 'title' | 'subtitle' | 'author' | 'largePrint'>, box: Box, where: string): PageDrawingResult {
  const st = styleFor(spec.largePrint);
  const texts: PlacedText[] = [];
  const parts = [
    { path: 'title', name: 'title', text: spec.title.trim(), style: st.title },
    { path: 'subtitle', name: 'subtitle', text: spec.subtitle.trim(), style: st.subtitle },
  ];
  const blocks: Record<string, Block> = {};
  for (const { path, name, text, style } of [...parts, { path: 'author', name: 'author', text: spec.author.trim(), style: st.author }]) {
    if (!text) continue;
    const block = shrinkToFit(text, style, box.width);
    if (!block) {
      return problem(path, `The ${name} doesn’t fit on the title page ${where}, even at ${withUnit(style.minSize, 'pt')} on ${style.maxLines} lines. Shorten it.`);
    }
    blocks[path] = block;
  }

  let top = box.y + box.height * (1 - TITLE_TOP);
  let previous: Block | null = null;
  let heading: PlacedText | undefined;
  for (const { path } of parts) {
    const block = blocks[path];
    if (!block) continue;
    if (previous) top -= 0.6 * previous.size;
    const m = fontMetrics(block.font);
    texts.push(...centredLines(block, box, top - m.ascent * block.size));
    if (path === 'title' && block.lines.length === 1) heading = texts.at(-1);
    top -= blockHeight(block);
    previous = block;
  }

  let floor = box.y;
  const author = blocks.author;
  if (author) {
    const m = fontMetrics(author.font);
    const lastBaseline = box.y + box.height * AUTHOR_BOTTOM - m.descent * author.size;
    const firstBaseline = lastBaseline + (author.lines.length - 1) * author.lineHeight;
    texts.push(...centredLines(author, box, firstBaseline));
    floor = firstBaseline + m.ascent * author.size + st.author.size;
  }
  if (top < floor) {
    return problem('title', `The title, subtitle and author don’t fit together on the title page ${where}. Shorten the title or subtitle.`);
  }
  return { ok: true, texts, rules: [], figure: null, ...(heading && { heading }) };
}

/** Where a section title page's text sits: its middle this far up the box. */
const DIVIDER_CENTRE = 0.58;

/**
 * A section's title page: its name, and the seller's line under it, centred a little above
 * the middle, at the title page's title and subtitle sizes. Paths name the section's field.
 */
export function layoutDividerPage({ title, line }: { title: string; line: string }, box: Box, largePrint: boolean, where: string): PageDrawingResult {
  const st = styleFor(largePrint);
  const parts = [
    { path: 'title', name: 'section name', text: title, style: st.title },
    { path: 'dividerLine', name: 'line under the section name', text: line, style: st.subtitle },
  ];
  const blocks: Block[] = [];
  for (const { path, name, text, style } of parts) {
    // One paragraph: a settings file may carry a line break or a run of spaces.
    const clean = text.replace(/\s+/g, ' ').trim();
    if (!clean) continue;
    const block = shrinkToFit(clean, style, box.width);
    if (!block) {
      return problem(path, `The ${name} doesn’t fit on its title page ${where}, even at ${withUnit(style.minSize, 'pt')} on ${style.maxLines} lines. Shorten it.`);
    }
    blocks.push(block);
  }
  const gap = (i: number) => (i === 0 ? 0 : 0.6 * blocks[i - 1]!.size);
  const height = blocks.reduce((h, b, i) => h + gap(i) + blockHeight(b), 0);
  if (height > box.height) return problem('title', `The section name and its line don’t fit together on its title page ${where}. Shorten one of them.`);
  let top = box.y + Math.min(box.height, box.height * DIVIDER_CENTRE + height / 2);
  top = Math.max(top, box.y + height);
  const texts: PlacedText[] = [];
  blocks.forEach((block, i) => {
    top -= gap(i);
    texts.push(...centredLines(block, box, top - fontMetrics(block.font).ascent * block.size));
    top -= blockHeight(block);
  });
  // The first block is the section's name (never empty: its type's name stands in).
  return { ok: true, texts, rules: [], figure: null, ...(blocks[0]?.lines.length === 1 && { heading: texts[0]! }) };
}

/**
 * Copyright page: the copyright text (placeholders filled in, one paragraph per line
 * break) and the optional credit line, in small type at the foot of the page, flush left.
 */
export function layoutCopyrightPage(
  spec: Pick<BookSpec, 'copyrightText' | 'copyrightCredit' | 'title' | 'author' | 'largePrint'>,
  box: Box,
  year: number,
  where: string,
): PageDrawingResult {
  const { font, size, leading } = styleFor(spec.largePrint).small;
  const m = fontMetrics(font);
  const lineHeight = size * leading;
  const paragraphGap = 0.5 * lineHeight;
  const paragraphs: { text: string; role?: 'credit' }[] = copyrightParagraphs(spec, year).map((text) => ({ text }));
  if (spec.copyrightCredit) paragraphs.push({ text: copyrightCreditText(), role: 'credit' });

  const wrapped: { lines: string[]; role?: 'credit' }[] = [];
  for (const { text, role } of paragraphs) {
    const wrap = wrapText(m, text, { size, width: box.width });
    if (!wrap.ok) return problem('copyrightText', `The copyright text doesn’t fit its page ${where}: ${wrap.error}`);
    wrapped.push({ lines: wrap.lines, ...(role && { role }) });
  }
  const lineCount = wrapped.reduce((n, p) => n + p.lines.length, 0);
  if (lineCount === 0) return { ok: true, texts: [], rules: [], figure: null };
  const height = (m.ascent - m.descent) * size + (lineCount - 1) * lineHeight + (wrapped.length - 1) * paragraphGap;
  if (height > box.height) return problem('copyrightText', `The copyright text is too long for its page ${where}. Shorten it.`);

  let baseline = box.y + height - m.ascent * size;
  const texts: PlacedText[] = [];
  wrapped.forEach(({ lines, role }, p) => {
    if (p > 0) baseline -= paragraphGap;
    lines.forEach((text, i) => {
      if (p > 0 || i > 0) baseline -= lineHeight;
      texts.push({ text, font, size, x: box.x, baseline, ...(role && { role }) });
    });
  });
  return { ok: true, texts, rules: [], figure: null };
}

/** "This book belongs to", centred a little above the middle, with a writing line under it. */
export function layoutBelongsToPage(box: Box, largePrint: boolean, where: string): PageDrawingResult {
  const st = styleFor(largePrint);
  const text = PAGE_HEADINGS.belongsTo;
  const fit = fitTextInBox(fontMetrics(st.heading.font), text, { width: box.width, size: st.heading.size, minSize: st.heading.minSize });
  if (!fit.ok) return problem('frontMatter.belongsTo', `“${text}” doesn’t fit its page ${where}. Turn the page off.`);
  const baseline = box.y + box.height * 0.62;
  const width = measureText(fontMetrics(st.heading.font), text, fit.size);
  const lineY = baseline - 2.5 * fit.size;
  const heading: PlacedText = { text, font: st.heading.font, size: fit.size, x: box.x + (box.width - width) / 2, baseline };
  return {
    ok: true,
    texts: [heading],
    heading,
    rules: [{ from: { x: box.x + box.width * 0.12, y: lineY }, to: { x: box.x + box.width * 0.88, y: lineY }, width: st.rule, shade: SHADES.black }],
    figure: null,
  };
}

/** The how-to-play example in a square `box`, by its renderer's own fit check; null when it doesn't fit. */
function exampleFigure(type: PuzzleKind, box: Box, largePrint: boolean, answerStyle: WordSearchAnswerStyle, sudokuSize: SudokuGridSize = 9): ExampleFigure | null {
  if (type === 'wordsearch') {
    const fit = fitWordSearch(box, { rows: 6, cols: 6, words: [] }, { mode: 'puzzle', largePrint, wordBank: false });
    return fit.ok ? { type, layout: fit.layout, answerStyle } : null;
  }
  if (type === 'maze') {
    const { cols, rows, openings } = MAZE_EXAMPLE;
    // The adults' minimum square: the kids' one grows Start and Finish too big for so small a maze.
    const fit = fitMaze(box, { cols, rows, endpoints: 'corners', exitSide: openings[1].side, mode: 'puzzle', minCellSizeIn: MAZE_MIN_CELL_IN.adults, largePrint });
    return fit.ok ? { type, layout: fit.layout } : null;
  }
  const style = largePrint ? SUDOKU_STYLES.largePrint : SUDOKU_STYLES.standard;
  const example = SUDOKU_BOX_EXAMPLES[sudokuSize];
  const cell = Math.min((Math.min(box.width, box.height) - style.thickLine) / Math.max(example.boxRows, example.boxCols), style.maxCell);
  const digitSize = cell * style.digitRatio;
  if (digitSize < style.minDigitSize) return null;
  const width = example.boxCols * cell;
  const height = example.boxRows * cell;
  return {
    type,
    layout: {
      example,
      grid: { x: box.x + (box.width - width) / 2, y: box.y + box.height - style.thickLine / 2 - height, width, height },
      cell,
      digitSize,
      thin: style.thinLine,
      thick: style.thickLine,
      fonts: { givens: style.fonts.givens, answers: style.fonts.answers },
    },
  };
}

/** What an example draws on: its frame (half the line outside the cells) or a maze's block with Start and Finish. */
function figureBounds(figure: ExampleFigure): Box {
  const grow = (b: Box, by: number) => ({ x: b.x - by, y: b.y - by, width: b.width + 2 * by, height: b.height + 2 * by });
  if (figure.type === 'wordsearch') return grow(figure.layout.grid, figure.layout.style.frameWidth / 2);
  if (figure.type === 'sudoku') return grow(figure.layout.grid, figure.layout.thick / 2);
  return figure.layout.block!;
}

/** The digits of the sudoku example and where each goes: the answer is the one in the answer shade. */
export function sudokuBoxDigits(layout: SudokuBoxLayout): { digit: number; answer: boolean; centre: Point }[] {
  const { grid, cell, example } = layout;
  const cols = example.boxCols;
  return example.digits.map((d, i) => ({
    digit: d === 0 ? example.answer : d,
    answer: d === 0,
    centre: { x: grid.x + ((i % cols) + 0.5) * cell, y: grid.y + grid.height - (Math.floor(i / cols) + 0.5) * cell },
  }));
}

/**
 * A how-to-play page: heading, the copy's paragraphs (flush left in a centred column no
 * wider than the style's measure), then the worked example and its caption when there's
 * room. Too little room for the text alone is a problem; for the example, it's left out.
 */
export function layoutHowToPlayPage(
  type: PuzzleKind,
  box: Box,
  {
    largePrint,
    answerStyle,
    sudokuSizes = [9],
    solutions = true,
  }: { largePrint: boolean; answerStyle: WordSearchAnswerStyle; sudokuSizes?: readonly SudokuGridSize[]; solutions?: boolean },
  where: string,
): PageDrawingResult {
  const st = styleFor(largePrint);
  const copy = howToPlayCopy(type, sudokuSizes, solutions);
  // The example box is the largest grid's (a 9 × 9 book: 3 × 3 missing its 5).
  const sudokuSize = [...sudokuSizes].sort((a, b) => b - a)[0] ?? 9;
  const fail = problem('frontMatter.howToPlay', `The how-to-play page for ${typeName(type)} doesn’t fit ${where}. Turn off how-to-play pages or choose a larger trim size.`);
  const head = layoutHeading(copy.heading, box, st.heading);
  if (!head.ok || !head.heading) return fail;
  const texts: PlacedText[] = [headingText(head.heading)];

  const { font, size, leading, measure } = st.body;
  const m = fontMetrics(font);
  const lineHeight = size * leading;
  const width = Math.min(box.width, measure);
  const column = { x: box.x + (box.width - width) / 2, width };
  // One line up from the first baseline (head.top less the ascent): each line steps down first.
  let baseline = head.top - m.ascent * size + lineHeight;
  for (const [p, paragraph] of copy.paragraphs.entries()) {
    if (p > 0) baseline -= 0.6 * lineHeight;
    const wrap = wrapText(m, paragraph, { size, width });
    if (!wrap.ok) return fail;
    for (const text of wrap.lines) {
      baseline -= lineHeight;
      texts.push({ text, font, size, x: column.x, baseline });
    }
  }
  const textBottom = baseline + m.descent * size;
  if (textBottom < box.y) return fail;

  const caption = wrapText(m, copy.caption, { size, width });
  const captionLines = caption.ok ? caption.lines : [];
  const captionHeight = (m.ascent - m.descent) * size + (captionLines.length - 1) * lineHeight;
  const side = Math.min(box.width, st.figure.max, textBottom - box.y - 2 * lineHeight - captionHeight);
  let figure: ExampleFigure | null = null;
  if (captionLines.length > 0 && side >= st.figure.min) {
    const top = textBottom - lineHeight;
    const square = { x: box.x + (box.width - side) / 2, y: top - side, width: side, height: side };
    const trial = exampleFigure(type, square, largePrint, answerStyle, sudokuSize);
    if (trial) {
      // Layouts move with their box: lay it out again so what it draws starts at the top of the square.
      const bounds = figureBounds(trial);
      figure = exampleFigure(type, { ...square, y: square.y + top - (bounds.y + bounds.height) }, largePrint, answerStyle, sudokuSize);
      const bottom = bounds.y + top - (bounds.y + bounds.height);
      texts.push(...centredLines({ lines: captionLines, font, size, lineHeight }, box, bottom - lineHeight - m.ascent * size));
    }
  }
  return { ok: true, texts, rules: [], figure, heading: texts[0]! };
}

/** A notes page: the "Notes" heading and writing lines down to the foot of the box. */
export function layoutNotesPage(box: Box, largePrint: boolean): PageDrawing {
  const st = styleFor(largePrint);
  const head = layoutHeading(PAGE_HEADINGS.notes, box, st.heading);
  const texts = head.ok && head.heading ? [headingText(head.heading)] : [];
  const top = head.ok ? head.top : box.y + box.height;
  const { gap, width, shade } = st.notes;
  const rules: PlacedRule[] = [];
  // Half the line's width inside every edge of the box.
  for (let y = top - gap; y - width / 2 >= box.y; y -= gap) {
    rules.push({ from: { x: box.x + width / 2, y }, to: { x: box.x + box.width - width / 2, y }, width, shade });
  }
  return { texts, rules, figure: null, ...(texts[0] && { heading: texts[0] }) };
}

/** The solutions heading at the top of `box` (the first solutions page's body), and the room left below it. */
export function layoutSolutionsHeading(box: Box, largePrint: boolean): { heading: HeadingLayout | null; area: Box } {
  const head = layoutHeading(PAGE_HEADINGS.solutions, box, styleFor(largePrint).solutions);
  if (!head.ok || !head.heading) return { heading: null, area: box };
  return { heading: head.heading, area: { x: box.x, y: box.y, width: box.width, height: head.top - box.y } };
}
