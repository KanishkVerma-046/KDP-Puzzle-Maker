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
  type SellerFontId,
  type Shade,
  type WordSearchAnswerStyle,
  type WordSearchLayout,
} from '@lib/pdf/fit';
import { ascentOf, descentOf, inkLeft, missingChars, sellerHeading } from '@lib/pdf/seller-font';
import type { SudokuGridSize } from '@lib/puzzles';
import { MAZE_MIN_CELL_IN } from '@lib/puzzles/maze/presets';
import { CROSSWORD_STYLES, type CrosswordStyle } from '@lib/pdf/crossword';
import { markReach } from './page-style';
import type { PuzzleKind } from '@lib/workers/protocol';
import { CROSSWORD_EXAMPLE, FILLIN_EXAMPLE, howToPlayCopy, MAZE_EXAMPLE, SCRAMBLE_EXAMPLE, SUDOKU_BOX_EXAMPLES, type ClueMode, type SudokuBoxExample } from './examples';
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

/** The word scramble example: the letters, then a line with the word on it. */
export interface ScrambleExampleLayout {
  /** What the example covers. */
  bounds: Box;
  size: number;
  font: PdfFontId;
  answerFont: PdfFontId;
  letters: Point;
  line: { from: Point; to: Point };
  answer: Point;
}

/** A how-to-play example, laid out by its puzzle's own fit check. */
export type ExampleFigure =
  | { type: 'wordsearch'; layout: WordSearchLayout; answerStyle: WordSearchAnswerStyle }
  | { type: 'sudoku'; layout: SudokuBoxLayout }
  | { type: 'maze'; layout: MazeLayout }
  | { type: 'scramble'; layout: ScrambleExampleLayout }
  | { type: 'fillin'; layout: { x: number; top: number; cell: number; font: PdfFontId } }
  | { type: 'crossword'; layout: { x: number; top: number; cell: number; style: CrosswordStyle } };

export interface PageDrawing {
  texts: PlacedText[];
  rules: PlacedRule[];
  figure: ExampleFigure | null;
  /** The page's heading, or a wrapped title's last line (a member of `texts`), for a page style's mark. */
  heading?: PlacedText;
  /** With a seller font: texts it couldn't set, which stay in the book's own font. */
  kept?: string[];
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
  /** Above the first baseline and below the last (negative), as multiples of the size. */
  ascent: number;
  descent: number;
}

/** A block in one font. A seller font's lines never touch: its line height grows to its ink. */
function block(lines: string[], font: PdfFontId, size: number, leading: number): Block {
  const m = fontMetrics(font);
  const all = lines.join('');
  const ascent = ascentOf(m, all);
  const descent = descentOf(m, all);
  return { lines, font, size, ascent, descent, lineHeight: m.ink ? Math.max(size * leading, (ascent - descent) * size * 1.05) : size * leading };
}

/** Whether the seller font has every character of `text`. */
const covers = (face: SellerFontId, text: string): boolean => missingChars(face, text).length === 0;

/** Wraps `text` at the largest size from the style's down to its minimum (0.5 pt steps) that keeps to its lines. */
function shrinkToFit(text: string, style: ShrinkingStyle, width: number): Block | null {
  const font = fontMetrics(style.font);
  for (let size = style.size; size >= style.minSize - 1e-9; size -= 0.5) {
    const wrap = wrapText(font, text, { size, width });
    if (wrap.ok && wrap.lines.length <= style.maxLines) return block(wrap.lines, style.font, size, style.leading);
  }
  return null;
}

/** Ascent of the first line to descent of the last. */
function blockHeight({ lines, size, lineHeight, ascent, descent }: Block): number {
  return (ascent - descent) * size + (lines.length - 1) * lineHeight;
}

/** A block's lines centred across `box`, the first on `baseline`. */
function centredLines({ lines, font, size, lineHeight }: Pick<Block, 'lines' | 'font' | 'size' | 'lineHeight'>, box: Box, baseline: number): PlacedText[] {
  const m = fontMetrics(font);
  return lines.map((text, i) => ({ text, font, size, x: box.x + (box.width - measureText(m, text, size)) / 2 + inkLeft(m, text, size), baseline: baseline - i * lineHeight }));
}

/** A block of `text` in the seller font when it can set it, else in the style's; `kept` gets what it couldn't. */
function fitBlock(text: string, style: ShrinkingStyle, width: number, face: SellerFontId | undefined, kept: string[]): Block | null {
  if (face) {
    const own = covers(face, text) ? shrinkToFit(text, { ...style, font: face }, width) : null;
    if (own) return own;
    kept.push(text);
  }
  return shrinkToFit(text, style, width);
}

const headingText = (h: HeadingLayout): PlacedText => ({ text: h.text, font: h.font, size: h.size, x: h.x, baseline: h.baseline });

/**
 * Where the text below a heading block may start: under its heading mark, in a seller font
 * (the built-in fonts' gaps already clear it). Reserved with or without a page style, so a
 * style never moves text.
 */
function underMark(placed: PlacedText, block: Block): number {
  return fontMetrics(block.font).ink ? placed.baseline - markReach(placed) : Infinity;
}

/** Where the title block starts, down from the top of the box, and where the author ends, up from its foot. */
const TITLE_TOP = 0.2;
const AUTHOR_BOTTOM = 0.08;

/**
 * Title page: title, subtitle and author centred, the title block a fifth of the way down
 * and the author near the foot. Long text wraps and shrinks to the style's minimum.
 */
export function layoutTitlePage(spec: Pick<BookSpec, 'title' | 'subtitle' | 'author' | 'largePrint'>, box: Box, where: string, face?: SellerFontId): PageDrawingResult {
  const kept: string[] = [];
  const st = styleFor(spec.largePrint);
  const texts: PlacedText[] = [];
  const parts = [
    { path: 'title', name: 'title', text: spec.title.trim(), style: st.title },
    { path: 'subtitle', name: 'subtitle', text: spec.subtitle.trim(), style: st.subtitle },
  ];
  const blocks: Record<string, Block> = {};
  for (const { path, name, text, style } of [...parts, { path: 'author', name: 'author', text: spec.author.trim(), style: st.author }]) {
    if (!text) continue;
    const block = fitBlock(text, style, box.width, face, kept);
    if (!block) {
      return problem(path, `The ${name} doesn’t fit on the title page ${where}, even at ${withUnit(style.minSize, 'pt')} on ${style.maxLines} lines. Shorten it.`);
    }
    blocks[path] = block;
  }

  let top = box.y + box.height * (1 - TITLE_TOP);
  let previous: Block | null = null;
  let heading: PlacedText | undefined;
  let clear = Infinity;
  for (const { path } of parts) {
    const block = blocks[path];
    if (!block) continue;
    if (previous) top = Math.min(top - 0.6 * previous.size, clear);
    const m = fontMetrics(block.font);
    texts.push(...centredLines(block, box, top - (m.ink ? block.ascent : m.ascent) * block.size));
    if (path === 'title') heading = texts.at(-1);
    top -= blockHeight(block);
    if (path === 'title') clear = underMark(heading!, block);
    previous = block;
  }
  // The author keeps clear of the mark too, when nothing else comes between.
  if (!blocks.subtitle) top = Math.min(top, clear);

  let floor = box.y;
  const author = blocks.author;
  if (author) {
    const lastBaseline = box.y + box.height * AUTHOR_BOTTOM - author.descent * author.size;
    const firstBaseline = lastBaseline + (author.lines.length - 1) * author.lineHeight;
    texts.push(...centredLines(author, box, firstBaseline));
    floor = firstBaseline + author.ascent * author.size + st.author.size;
  }
  if (top < floor) {
    // Too tall in the seller font: the whole page keeps the book's own.
    if (face) {
      const site = layoutTitlePage(spec, box, where);
      return site.ok ? { ...site, kept: [spec.title.trim()] } : site;
    }
    return problem('title', `The title, subtitle and author don’t fit together on the title page ${where}. Shorten the title or subtitle.`);
  }
  return { ok: true, texts, rules: [], figure: null, ...(heading && { heading }), ...(kept.length > 0 && { kept }) };
}

/** Where a section title page's text sits: its middle this far up the box. */
const DIVIDER_CENTRE = 0.58;

/**
 * A section's title page: its name, and the seller's line under it, centred a little above
 * the middle, at the title page's title and subtitle sizes. Paths name the section's field.
 */
export function layoutDividerPage({ title, line }: { title: string; line: string }, box: Box, largePrint: boolean, where: string, face?: SellerFontId): PageDrawingResult {
  const kept: string[] = [];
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
    const block = fitBlock(clean, style, box.width, face, kept);
    if (!block) {
      return problem(path, `The ${name} doesn’t fit on its title page ${where}, even at ${withUnit(style.minSize, 'pt')} on ${style.maxLines} lines. Shorten it.`);
    }
    blocks.push(block);
  }
  // The gap under the name, widened when a seller font's mark needs it.
  const gap = (i: number) => {
    if (i === 0) return 0;
    const name = blocks[0]!;
    const usual = 0.6 * blocks[i - 1]!.size;
    if (!fontMetrics(name.font).ink) return usual;
    const last = { text: name.lines.at(-1)!, font: name.font, size: name.size };
    return Math.max(usual, markReach(last) + name.descent * name.size);
  };
  const height = blocks.reduce((h, b, i) => h + gap(i) + blockHeight(b), 0);
  if (height > box.height && face) {
    const site = layoutDividerPage({ title, line }, box, largePrint, where);
    return site.ok ? { ...site, kept: [title] } : site;
  }
  if (height > box.height) return problem('title', `The section name and its line don’t fit together on its title page ${where}. Shorten one of them.`);
  let top = box.y + Math.min(box.height, box.height * DIVIDER_CENTRE + height / 2);
  top = Math.max(top, box.y + height);
  const texts: PlacedText[] = [];
  blocks.forEach((block, i) => {
    top -= gap(i);
    texts.push(...centredLines(block, box, top - block.ascent * block.size));
    top -= blockHeight(block);
  });
  // The first block is the section's name (never empty: its type's name stands in).
  return { ok: true, texts, rules: [], figure: null, heading: texts[blocks[0]!.lines.length - 1]!, ...(kept.length > 0 && { kept }) };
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
  face?: SellerFontId,
): PageDrawingResult {
  const { font, size, leading } = styleFor(spec.largePrint).small;
  const paragraphs: { text: string; role?: 'credit' }[] = copyrightParagraphs(spec, year).map((text) => ({ text }));
  if (spec.copyrightCredit) paragraphs.push({ text: copyrightCreditText(), role: 'credit' });
  const set = (id: PdfFontId, at: number) => copyrightAt(paragraphs, box, where, id, at, leading);
  const site = set(font, size);
  // Large print keeps its body text in Atkinson.
  if (!face || spec.largePrint || !site.ok || site.texts.length === 0) return site;
  if (paragraphs.every((p) => covers(face, p.text))) {
    for (let at = size; at >= COPYRIGHT_MIN_SIZE; at -= 0.5) {
      const own = set(face, at);
      if (own.ok) return own;
    }
  }
  return { ...site, kept: [paragraphs[0]!.text] };
}

/** The smallest a seller font sets the copyright page before it stays in the book's own. */
const COPYRIGHT_MIN_SIZE = 8;

function copyrightAt(paragraphs: readonly { text: string; role?: 'credit' }[], box: Box, where: string, font: PdfFontId, size: number, leading: number): PageDrawingResult {
  const m = fontMetrics(font);
  const all = paragraphs.map((p) => p.text).join('');
  const { lineHeight, ascent, descent } = block([all], font, size, leading);
  const paragraphGap = 0.5 * lineHeight;

  const wrapped: { lines: string[]; role?: 'credit' }[] = [];
  for (const { text, role } of paragraphs) {
    const wrap = wrapText(m, text, { size, width: box.width });
    if (!wrap.ok) return problem('copyrightText', `The copyright text doesn’t fit its page ${where}: ${wrap.error}`);
    wrapped.push({ lines: wrap.lines, ...(role && { role }) });
  }
  const lineCount = wrapped.reduce((n, p) => n + p.lines.length, 0);
  if (lineCount === 0) return { ok: true, texts: [], rules: [], figure: null };
  const height = (ascent - descent) * size + (lineCount - 1) * lineHeight + (wrapped.length - 1) * paragraphGap;
  if (height > box.height) return problem('copyrightText', `The copyright text is too long for its page ${where}. Shorten it.`);

  let baseline = box.y + height - ascent * size;
  const texts: PlacedText[] = [];
  wrapped.forEach(({ lines, role }, p) => {
    if (p > 0) baseline -= paragraphGap;
    lines.forEach((text, i) => {
      if (p > 0 || i > 0) baseline -= lineHeight;
      texts.push({ text, font, size, x: box.x + inkLeft(m, text, size), baseline, ...(role && { role }) });
    });
  });
  return { ok: true, texts, rules: [], figure: null };
}

/** "This book belongs to", centred a little above the middle, with a writing line under it. */
export function layoutBelongsToPage(box: Box, largePrint: boolean, where: string, face?: SellerFontId): PageDrawingResult {
  const st = styleFor(largePrint);
  const text = PAGE_HEADINGS.belongsTo;
  const fit = fitTextInBox(fontMetrics(st.heading.font), text, { width: box.width, size: st.heading.size, minSize: st.heading.minSize });
  if (!fit.ok) return problem('frontMatter.belongsTo', `“${text}” doesn’t fit its page ${where}. Turn the page off.`);
  const baseline = box.y + box.height * 0.62;
  const width = measureText(fontMetrics(st.heading.font), text, fit.size);
  const lineY = baseline - 2.5 * fit.size;
  const heading: PlacedText = { text, font: st.heading.font, size: fit.size, x: box.x + (box.width - width) / 2, baseline };
  const own = face ? sellerHeading(face, heading, box, largePrint) : null;
  return {
    ok: true,
    texts: [own ?? heading],
    heading,
    ...(face && !own && { kept: [text] }),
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
  if (type === 'crossword') {
    const style = CROSSWORD_STYLES[largePrint ? 'largePrint' : 'standard'];
    const size = CROSSWORD_EXAMPLE.rows.length;
    const cell = Math.min((Math.min(box.width, box.height) - 2) / size, style.cell.max);
    if (cell < style.cell.min) return null;
    return { type, layout: { x: box.x + (box.width - size * cell) / 2, top: box.y + box.height - 1, cell, style } };
  }
  if (type === 'fillin') {
    const { size } = FILLIN_EXAMPLE.settings;
    const cell = Math.min((Math.min(box.width, box.height) - 2) / size, largePrint ? 36 : 28);
    const font: PdfFontId = largePrint ? 'atkinson-bold' : 'geist-semibold';
    // The digits are 0.62 of a square.
    if (cell * 0.62 < (largePrint ? 16 : 7)) return null;
    return { type, layout: { x: box.x + (box.width - size * cell) / 2, top: box.y + box.height - 1, cell, font } };
  }
  if (type === 'scramble') {
    const [font, answerFont]: [PdfFontId, PdfFontId] = largePrint ? ['atkinson-bold', 'atkinson-bold'] : ['geist-medium', 'geist-semibold'];
    const size = largePrint ? 22 : 18;
    const lettersWidth = measureText(fontMetrics(font), SCRAMBLE_EXAMPLE.scrambled, size);
    const lineWidth = 5 * size;
    const width = lettersWidth + size + lineWidth;
    const height = 1.5 * size;
    if (width > box.width || height > box.height) return null;
    const left = box.x + (box.width - width) / 2;
    const y = box.y + box.height - size;
    const from = left + lettersWidth + size;
    return {
      type,
      layout: {
        bounds: { x: left, y: y - 0.5 * size, width, height },
        size,
        font,
        answerFont,
        letters: { x: left, y },
        line: { from: { x: from, y: y - 0.2 * size }, to: { x: from + lineWidth, y: y - 0.2 * size } },
        answer: { x: from + 0.5 * size, y },
      },
    };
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
  if (figure.type === 'scramble') return figure.layout.bounds;
  if (figure.type === 'crossword') {
    const { x, top, cell } = figure.layout;
    const side = CROSSWORD_EXAMPLE.rows.length * cell;
    return { x, y: top - side, width: side, height: side };
  }
  if (figure.type === 'fillin') {
    const { x, top, cell } = figure.layout;
    const side = FILLIN_EXAMPLE.settings.size * cell;
    return { x, y: top - side, width: side, height: side };
  }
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

interface HowToPlayOptions {
  largePrint: boolean;
  answerStyle: WordSearchAnswerStyle;
  sudokuSizes?: readonly SudokuGridSize[];
  solutions?: boolean;
  clues?: ClueMode;
}

/** The smallest a seller font sets the how-to-play text before it stays in the book's own (points). */
const BODY_MIN_SIZE = 9;

/**
 * A how-to-play page: heading, the copy's paragraphs (flush left in a centred column no
 * wider than the style's measure), then the worked example and its caption when there's
 * room. Too little room for the text alone is a problem; for the example, it's left out.
 */
export function layoutHowToPlayPage(
  type: PuzzleKind,
  box: Box,
  { largePrint, answerStyle, sudokuSizes = [9], solutions = true, clues = 'none' }: HowToPlayOptions,
  where: string,
  face?: SellerFontId,
): PageDrawingResult {
  const st = styleFor(largePrint);
  const copy = howToPlayCopy(type, sudokuSizes, solutions, clues);
  // The example box is the largest grid's (a 9 × 9 book: 3 × 3 missing its 5).
  const sudokuSize = [...sudokuSizes].sort((a, b) => b - a)[0] ?? 9;
  const fail = problem('frontMatter.howToPlay', `The how-to-play page for ${typeName(type)} doesn’t fit ${where}. Turn off how-to-play pages or choose a larger trim size.`);
  const head = layoutHeading(copy.heading, box, st.heading);
  if (!head.ok || !head.heading) return fail;

  const { leading, measure } = st.body;
  const width = Math.min(box.width, measure);
  const column = { x: box.x + (box.width - width) / 2, width };

  const body = (font: PdfFontId, size: number): { texts: PlacedText[]; figure: ExampleFigure | null } | null => {
    const m = fontMetrics(font);
    const texts: PlacedText[] = [];
    const { lineHeight, ascent, descent } = block([copy.paragraphs.join('') + copy.caption], font, size, leading);
    // One line up from the first baseline (head.top less the ascent): each line steps down first.
    let baseline = head.top - ascent * size + lineHeight;
    for (const [p, paragraph] of copy.paragraphs.entries()) {
      if (p > 0) baseline -= 0.6 * lineHeight;
      const wrap = wrapText(m, paragraph, { size, width });
      if (!wrap.ok) return null;
      for (const text of wrap.lines) {
        baseline -= lineHeight;
        texts.push({ text, font, size, x: column.x + inkLeft(m, text, size), baseline });
      }
    }
    const textBottom = baseline + descent * size;
    if (textBottom < box.y) return null;

    const caption = wrapText(m, copy.caption, { size, width });
    const captionLines = caption.ok ? caption.lines : [];
    const captionHeight = (ascent - descent) * size + (captionLines.length - 1) * lineHeight;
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
        texts.push(...centredLines({ lines: captionLines, font, size, lineHeight }, box, bottom - lineHeight - ascent * size));
      }
    }
    return { texts, figure };
  };

  const site = body(st.body.font, st.body.size);
  if (!site) return fail;
  const heading = headingText(head.heading);
  if (!face) return { ok: true, texts: [heading, ...site.texts], rules: [], figure: site.figure, heading };

  const kept: string[] = [];
  const title = sellerHeading(face, head.heading, box, largePrint);
  if (!title) kept.push(head.heading.text);
  let own: ReturnType<typeof body> = null;
  // Large print keeps its body text in Atkinson.
  if (!largePrint) {
    if ([...copy.paragraphs, copy.caption].every((text) => covers(face, text))) {
      for (let size = st.body.size; !own && size >= BODY_MIN_SIZE; size -= 0.5) {
        const trial = body(face, size);
        // Never at the price of the worked example.
        if (trial && (trial.figure || !site.figure)) own = trial;
      }
    }
    if (!own) kept.push(copy.paragraphs[0]!);
  }
  const chosen = own ?? site;
  return { ok: true, texts: [title ? headingText(title) : heading, ...chosen.texts], rules: [], figure: chosen.figure, heading, ...(kept.length > 0 && { kept }) };
}

/** A notes page: the "Notes" heading and writing lines down to the foot of the box. */
export function layoutNotesPage(box: Box, largePrint: boolean, face?: SellerFontId): PageDrawing {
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
  const own = face && head.ok && head.heading ? sellerHeading(face, head.heading, box, largePrint) : null;
  return { texts: own ? [headingText(own)] : texts, rules, figure: null, ...(texts[0] && { heading: texts[0] }) };
}

/** The solutions heading at the top of `box` (the first solutions page's body), and the room left below it. */
export function layoutSolutionsHeading(box: Box, largePrint: boolean): { heading: HeadingLayout | null; area: Box } {
  const head = layoutHeading(PAGE_HEADINGS.solutions, box, styleFor(largePrint).solutions);
  if (!head.ok || !head.heading) return { heading: null, area: box };
  return { heading: head.heading, area: { x: box.x, y: box.y, width: box.width, height: head.top - box.y } };
}
