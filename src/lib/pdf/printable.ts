import { site } from '@config/site';
import { contentBox, getTrim, inToPt, mmToIn, pageRangeFor } from '@lib/kdp';
import type { MazeResult, SudokuResult, WordSearchResult } from '@lib/puzzles';
import { addPageOfSize, createDocument, pageSizePt, type PdfDocument } from './document';
import { fontMetrics, type FontBytes, type PdfFontId } from './fonts';
import { PdfFitError, type PuzzleMode } from './layout';
import { drawMaze, MAZE_STYLES } from './maze';
import type { Box, PdfPage } from './page';
import { drawSudoku, SUDOKU_STYLES } from './sudoku';
import { fitTextInBox, measureText } from './text';
import { drawWordSearch, WORD_SEARCH_STYLES, type WordSearchAnswerStyle } from './wordsearch';

/*
 * Single-page printables: one puzzle on a page, optionally its answer on a second page.
 * Letter and A4 are home-printing sizes with 0.5 in margins all round (not KDP rules,
 * so they live here); a KDP trim id uses that trim and its content box, as in a book.
 * An optional credit line sits at the bottom; generated puzzles never need attribution.
 */

/** Home-printing page sizes in inches, and their margin. */
export const HOME_PAGE_SIZES = {
  letter: { width: 8.5, height: 11 },
  a4: { width: mmToIn(210), height: mmToIn(297) },
} as const;
export const HOME_MARGIN_IN = 0.5;

/** 'letter', 'a4', or a KDP trim id such as '6x9'. */
export type PrintablePageSize = keyof typeof HOME_PAGE_SIZES | (string & {});

export type PrintableInput =
  | { kind: 'wordsearch'; result: WordSearchResult; answerStyle?: WordSearchAnswerStyle }
  | { kind: 'sudoku'; result: SudokuResult; difficultyLabel?: string }
  | { kind: 'maze'; result: MazeResult; minCellSizeIn: number };

export interface PrintableOptions {
  pageSize: PrintablePageSize;
  includeAnswerPage: boolean;
  largePrint: boolean;
  title?: string;
  /** "Made with <site> · <host>" at the foot of each page. Default: on for Letter and A4, off for KDP trims. */
  credit?: boolean;
}

/** The credit line: small in every print size (the one text item large print exempts). */
const CREDIT_SIZE = 8;
const CREDIT_GAP = 8;

const isHomeSize = (size: PrintablePageSize): size is keyof typeof HOME_PAGE_SIZES => Object.hasOwn(HOME_PAGE_SIZES, size);

export const creditText = (): string => `Made with ${site.name} · ${new URL(site.url).host}`;

const creditFont = (largePrint: boolean): PdfFontId => (largePrint ? 'atkinson-regular' : 'geist-regular');

export interface PrintableLayout {
  /** Page size in points. */
  size: { width: number; height: number };
  /** The printable area: 0.5 in in from each edge, or the KDP content box. */
  content: Box;
  /** Where the puzzle goes (the content box less the credit band). */
  box: Box;
  credit: { text: string; font: PdfFontId; size: number; x: number; baseline: number } | null;
}

/**
 * Page size, puzzle box and credit line for page 1 (puzzle) or 2 (answer). The UI can
 * pass `box` to fitWordSearch / fitSudoku / fitMaze to check a printable before making it.
 */
export function printableLayout(
  pageSize: PrintablePageSize,
  { page, credit, largePrint }: { page: 1 | 2; credit: boolean; largePrint: boolean },
): PrintableLayout {
  let size: { width: number; height: number };
  let content: Box;
  if (isHomeSize(pageSize)) {
    const home = HOME_PAGE_SIZES[pageSize];
    size = { width: inToPt(home.width), height: inToPt(home.height) };
    const margin = inToPt(HOME_MARGIN_IN);
    content = { x: margin, y: margin, width: size.width - 2 * margin, height: size.height - 2 * margin };
  } else {
    const trim = getTrim(pageSize);
    size = pageSizePt({ trim, bleed: false });
    const { x, y, width, height } = contentBox({ trim, pageCount: pageRangeFor(trim).min, pageNumber: page, bleed: false });
    content = { x, y, width, height };
  }
  if (!credit) return { size, content, box: content, credit: null };

  const font = creditFont(largePrint);
  const metrics = fontMetrics(font);
  const text = creditText();
  const fit = fitTextInBox(metrics, text, { width: content.width, size: CREDIT_SIZE });
  if (!fit.ok) throw new PdfFitError(`The credit line doesn’t fit this page; turn it off.`);
  const band = (metrics.ascent - metrics.descent) * fit.size + CREDIT_GAP;
  return {
    size,
    content,
    box: { x: content.x, y: content.y + band, width: content.width, height: content.height - band },
    credit: {
      text,
      font,
      size: fit.size,
      x: content.x + (content.width - measureText(metrics, text, fit.size)) / 2,
      baseline: content.y - metrics.descent * fit.size,
    },
  };
}

/** The fonts a printable uses, so the caller fetches (and the PDF embeds) only those. */
export function printableFonts(
  kind: PrintableInput['kind'],
  { largePrint, includeAnswerPage, credit }: { largePrint: boolean; includeAnswerPage: boolean; credit: boolean },
): PdfFontId[] {
  const ids = new Set<PdfFontId>();
  if (kind === 'wordsearch') {
    const { heading, letters, words, answerLetters } = (largePrint ? WORD_SEARCH_STYLES.largePrint : WORD_SEARCH_STYLES.standard).fonts;
    [heading, letters, words, ...(includeAnswerPage ? [answerLetters] : [])].forEach((id) => ids.add(id));
  } else if (kind === 'sudoku') {
    const { heading, givens, answerGivens, answers } = (largePrint ? SUDOKU_STYLES.largePrint : SUDOKU_STYLES.standard).fonts;
    [heading, givens, ...(includeAnswerPage ? [answerGivens, answers] : [])].forEach((id) => ids.add(id));
  } else {
    const { heading, label } = (largePrint ? MAZE_STYLES.largePrint : MAZE_STYLES.standard).fonts;
    [heading, label].forEach((id) => ids.add(id));
  }
  if (credit) ids.add(creditFont(largePrint));
  return [...ids].sort();
}

const creditDefault = (pageSize: PrintablePageSize) => isHomeSize(pageSize);

function drawPuzzle(page: PdfPage, box: Box, input: PrintableInput, mode: PuzzleMode, { largePrint, title }: PrintableOptions) {
  const common = { mode, largePrint, ...(title !== undefined && { title }) };
  if (input.kind === 'wordsearch') {
    return drawWordSearch(page, box, input.result, { ...common, ...(input.answerStyle !== undefined && { answerStyle: input.answerStyle }) });
  }
  if (input.kind === 'sudoku') {
    return drawSudoku(page, box, input.result, { ...common, ...(input.difficultyLabel !== undefined && { difficultyLabel: input.difficultyLabel }) });
  }
  return drawMaze(page, box, input.result, { ...common, minCellSizeIn: input.minCellSizeIn });
}

/**
 * Draws the printable's pages into `doc` and returns each page with its puzzle box.
 * Throws PdfFitError (nothing useful drawn) when the puzzle doesn't fit the page.
 */
export function renderPrintable(
  doc: PdfDocument,
  options: PrintableOptions & PrintableInput,
): { page: PdfPage; box: Box; content: Box }[] {
  const credit = options.credit ?? creditDefault(options.pageSize);
  const modes: PuzzleMode[] = options.includeAnswerPage ? ['puzzle', 'answer'] : ['puzzle'];
  return modes.map((mode, i) => {
    const layout = printableLayout(options.pageSize, { page: (i + 1) as 1 | 2, credit, largePrint: options.largePrint });
    const page = addPageOfSize(doc, layout.size);
    const fit = drawPuzzle(page, layout.box, options, mode, options);
    if (!fit.ok) throw new PdfFitError(fit.error);
    if (layout.credit) {
      const { text, font, size, x, baseline } = layout.credit;
      page.text(text, { x, y: baseline, font, size, role: 'credit' });
    }
    return { page, box: layout.box, content: layout.content };
  });
}

const KIND_NAMES = { wordsearch: 'Word search', sudoku: 'Sudoku', maze: 'Maze' } as const;

/**
 * A printable PDF of one puzzle (and its answer page). Fonts: pass at least
 * printableFonts(...); only those are embedded. Same input and creationDate, same bytes.
 */
export async function exportPrintable(
  options: PrintableOptions & PrintableInput & { fonts: FontBytes; creationDate?: Date },
): Promise<Uint8Array> {
  const credit = options.credit ?? creditDefault(options.pageSize);
  const needed = printableFonts(options.kind, { largePrint: options.largePrint, includeAnswerPage: options.includeAnswerPage, credit });
  const fonts: FontBytes = {};
  for (const id of needed) {
    const bytes = options.fonts[id];
    if (!bytes) throw new Error(`Font "${id}" is needed for this printable but wasn't passed.`);
    fonts[id] = bytes;
  }
  const doc = await createDocument({
    title: options.title ?? KIND_NAMES[options.kind],
    author: site.name,
    fonts,
    ...(options.creationDate && { creationDate: options.creationDate }),
  });
  renderPrintable(doc, { ...options, credit });
  return doc.save();
}
