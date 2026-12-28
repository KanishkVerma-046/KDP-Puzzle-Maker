import { site } from '@config/site';
import { contentBox, getTrim, inToPt, mmToIn, pageRangeFor } from '@lib/kdp';
import { fontMetrics, type PdfFontId } from './fonts';
import { PdfFitError } from './layout';
import { MAZE_STYLES } from './maze';
import type { Box } from './page';
import { pageSizePt } from './page-size';
import { SCRAMBLE_STYLES } from './scramble';
import { SUDOKU_STYLES } from './sudoku';
import { fitTextInBox, measureText } from './text';
import { WORD_SEARCH_STYLES } from './wordsearch';
// Last: loading it first would change the order of an import cycle (printable-text → fit).
import { FILLIN_STYLES } from './fillin';
import { CROSSWORD_STYLES } from './crossword';
import { NONOGRAM_STYLES } from './nonogram';

/*
 * Page geometry of single-page printables (printable.ts draws them): page size, the box
 * the puzzle goes in, the credit line, and the fonts needed. No pdf-lib here, so the UI
 * can fit-check a printable before anything heavy loads.
 */

/** Home-printing page sizes in inches, and their margin. */
export const HOME_PAGE_SIZES = {
  letter: { width: 8.5, height: 11 },
  a4: { width: mmToIn(210), height: mmToIn(297) },
} as const;
export const HOME_MARGIN_IN = 0.5;

/** 'letter', 'a4', or a KDP trim id such as '6x9'. */
export type PrintablePageSize = keyof typeof HOME_PAGE_SIZES | (string & {});

export type PrintableKind = 'wordsearch' | 'sudoku' | 'maze' | 'scramble' | 'fillin' | 'crossword' | 'nonogram';

/** The credit line: small in every print size (the one text item large print exempts). */
const CREDIT_SIZE = 8;
const CREDIT_GAP = 8;

export const isHomeSize = (size: PrintablePageSize): size is keyof typeof HOME_PAGE_SIZES => Object.hasOwn(HOME_PAGE_SIZES, size);

export const creditText = (): string => `Made with ${site.name} · ${new URL(site.url).host}`;

export const creditFont = (largePrint: boolean): PdfFontId => (largePrint ? 'atkinson-regular' : 'geist-regular');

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
  kind: PrintableKind,
  { largePrint, includeAnswerPage, credit }: { largePrint: boolean; includeAnswerPage: boolean; credit: boolean },
): PdfFontId[] {
  const ids = new Set<PdfFontId>();
  if (kind === 'wordsearch') {
    const { heading, letters, words, answerLetters } = (largePrint ? WORD_SEARCH_STYLES.largePrint : WORD_SEARCH_STYLES.standard).fonts;
    [heading, letters, words, ...(includeAnswerPage ? [answerLetters] : [])].forEach((id) => ids.add(id));
  } else if (kind === 'sudoku') {
    const { heading, givens, answerGivens, answers } = (largePrint ? SUDOKU_STYLES.largePrint : SUDOKU_STYLES.standard).fonts;
    [heading, givens, ...(includeAnswerPage ? [answerGivens, answers] : [])].forEach((id) => ids.add(id));
  } else if (kind === 'scramble') {
    const { heading, label, letters, hint, answer } = (largePrint ? SCRAMBLE_STYLES.largePrint : SCRAMBLE_STYLES.standard).fonts;
    [heading, label, letters, hint, ...(includeAnswerPage ? [answer] : [])].forEach((id) => ids.add(id));
  } else if (kind === 'nonogram') {
    const { heading, label, hint, clue } = (largePrint ? NONOGRAM_STYLES.largePrint : NONOGRAM_STYLES.standard).fonts;
    [heading, label, hint, clue].forEach((id) => ids.add(id));
  } else if (kind === 'crossword') {
    const { heading, label, clue, group, number, answer } = (largePrint ? CROSSWORD_STYLES.largePrint : CROSSWORD_STYLES.standard).fonts;
    [heading, label, clue, group, number, ...(includeAnswerPage ? [answer] : [])].forEach((id) => ids.add(id));
  } else if (kind === 'fillin') {
    const { heading, label, list, group, hint, answer } = (largePrint ? FILLIN_STYLES.largePrint : FILLIN_STYLES.standard).fonts;
    [heading, label, list, group, hint, ...(includeAnswerPage ? [answer] : [])].forEach((id) => ids.add(id));
  } else {
    const { heading, label } = (largePrint ? MAZE_STYLES.largePrint : MAZE_STYLES.standard).fonts;
    [heading, label].forEach((id) => ids.add(id));
  }
  if (credit) ids.add(creditFont(largePrint));
  return [...ids].sort();
}

/** The credit line's default: on for Letter and A4, off for KDP trims. */
export const creditDefault = (pageSize: PrintablePageSize): boolean => isHomeSize(pageSize);
