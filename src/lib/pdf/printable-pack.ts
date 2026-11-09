import { site } from '@config/site';
import type { MazeResult, SudokuResult, WordSearchResult } from '@lib/puzzles';
import { addPageOfSize, createDocument, type PdfDocument } from './document';
import type { FontBytes, PdfFontId } from './fonts';
import { layoutHeading, PdfFitError, type PuzzleMode } from './layout';
import { drawMazeSheet } from './maze-sheet';
import type { Box, PdfPage } from './page';
import { creditDefault, creditFont, printableFonts, printableLayout, type PrintablePageSize } from './printable-layout';
import type { PrintableSheetCount, SheetCount } from './sheet';
import { SUDOKU_STYLES } from './sudoku';
import { drawBlankSudokuSheet, drawSudokuSheet, sudokuPackSheets } from './sudoku-sheet';
import { thumbnailBoxes } from './thumbnail';
import {
  drawWordSearch,
  drawWordSearchThumbnail,
  WORD_SEARCH_STYLES,
  wordSearchThumbnailStyle,
  type WordSearchAnswerStyle,
} from './wordsearch';

/*
 * Printable packs: several puzzles in one home-printing PDF, then the answers at the back
 * (the site's ready-made printables, T19–T22).
 *
 * Word search: each puzzle on its own page. Answers come as full answer pages, one per
 * puzzle in the same order ('pages', what a single printable has), or as an answer key of
 * thumbnails several to a page, each labelled with its puzzle's number ('key'). One puzzle
 * with 'pages' draws exactly what exportPrintable draws.
 *
 * Sudoku (T20): sheets of 1, 2, 3, 4 or 6 puzzles (sudoku-sheet.ts), every puzzle sheet
 * first, then an answer sheet mirroring each one, in the same order; numbers run on across
 * sheets. Blank sudoku: pages of empty grids under a title line, no answers.
 *
 * Mazes (T22): sheets of 1, 2, 4 or 6 mazes (maze-sheet.ts), every puzzle sheet first, then
 * an answer sheet mirroring each one with the solution paths drawn in; numbers run on.
 */

export interface PrintablePackPuzzle {
  result: WordSearchResult;
  /** The puzzle's title: its heading is "Puzzle 3: Christmas" when numbered, "Christmas" when not. */
  title: string;
}

export interface SudokuPackPuzzle {
  result: SudokuResult;
  /** Its level as the sheet shows it ("Easy"). */
  level: string;
}

export interface MazePackPuzzle {
  result: MazeResult;
  /** Its level as the sheet heading shows it ("Easy"). */
  level: string;
  /** Smallest printed square, in inches (MAZE_MIN_CELL_IN for its audience). */
  minCellSizeIn: number;
}

export type PrintablePackAnswers = { layout: 'pages' } | { layout: 'key'; perPage: number };

interface PackCommon {
  pageSize: PrintablePageSize;
  largePrint: boolean;
  /** "Made with <site> · <host>" at the foot of each page. Default: on for Letter and A4. */
  credit?: boolean;
}

export interface WordSearchPackOptions extends PackCommon {
  kind: 'wordsearch';
  puzzles: readonly PrintablePackPuzzle[];
  /** Number the puzzles ("Puzzle 3", "Solution 3"); the answer key's labels always are. */
  numbered: boolean;
  answers: PrintablePackAnswers;
  answerStyle?: WordSearchAnswerStyle;
  /** Jumbo print (`JUMBO_PRINT`, T21): floors for the full pages' grid letters and word bank. */
  minLetterPt?: number;
  maxLetterPt?: number;
  minBankPt?: number;
}

export interface SudokuPackOptions extends PackCommon {
  kind: 'sudoku';
  /** A whole number of sheets: a multiple of perPage. */
  puzzles: readonly SudokuPackPuzzle[];
  perPage: PrintableSheetCount;
  /** The page heading ("Sudoku"), followed by the sheet's level. */
  heading: string;
  /** One per page: number the headings ("Puzzle 3: Sudoku · Easy"). Sheets always number their labels. */
  numbered: boolean;
}

export interface BlankSudokuPackOptions extends PackCommon {
  kind: 'sudoku-blank';
  perPage: SheetCount;
  /** Pages of grids. */
  pages: number;
  /** The title line on each page ("Blank sudoku grids"). */
  heading: string;
}

export interface MazePackOptions extends PackCommon {
  kind: 'maze';
  /** A whole number of sheets; the mazes on a sheet share size, endpoints, level and squares. */
  puzzles: readonly MazePackPuzzle[];
  perPage: SheetCount;
  /** The page heading ("Maze"), followed by the sheet's level. */
  heading: string;
  /** One per page: number the headings ("Puzzle 3: Maze · Easy"). Sheets always number their labels. */
  numbered: boolean;
}

export type PrintablePackOptions = WordSearchPackOptions | SudokuPackOptions | BlankSudokuPackOptions | MazePackOptions;

/** The answer key's page heading. */
export const ANSWER_KEY_HEADING = 'Answer key';

/** The label over puzzle `index` (0-based) in the answer key; its page heading starts the same way. */
export const answerKeyLabel = (index: number): string => `Puzzle ${index + 1}`;

export interface PackPage {
  page: PdfPage;
  /** The printable area and the room for puzzles (less the credit band). */
  content: Box;
  box: Box;
  mode: PuzzleMode;
  /** Which puzzles (0-based) this page shows; none on a blank grid page. */
  puzzles: number[];
}

/** Which puzzles each answer key page holds, in order. */
export function answerKeyPages(count: number, perPage: number): number[][] {
  if (!Number.isInteger(perPage) || perPage < 1) throw new Error(`Answers per page must be a whole number from 1, got ${perPage}.`);
  return Array.from({ length: Math.ceil(count / perPage) }, (_, p) =>
    Array.from({ length: Math.min(perPage, count - p * perPage) }, (_, i) => p * perPage + i),
  );
}

/**
 * Draws the pack into `doc`: every puzzle page, then the answers. Throws PdfFitError
 * (naming the puzzle or sheet) when anything doesn't fit the page.
 */
export function renderPrintablePack(doc: PdfDocument, options: PrintablePackOptions): PackPage[] {
  const { pageSize, largePrint } = options;
  const credit = options.credit ?? creditDefault(pageSize);
  const pages: PackPage[] = [];

  const addPage = () => {
    // KDP trims alternate right- and left-hand pages; Letter and A4 are the same either way.
    const layout = printableLayout(pageSize, { page: pages.length % 2 === 0 ? 1 : 2, credit, largePrint });
    const page = addPageOfSize(doc, layout.size);
    if (layout.credit) {
      const { text, font, size, x, baseline } = layout.credit;
      page.text(text, { x, y: baseline, font, size, role: 'credit' });
    }
    return { page, layout };
  };

  if (options.kind === 'sudoku') {
    const { puzzles, perPage, heading, numbered } = options;
    if (puzzles.length === 0) throw new Error('A printable pack needs at least one puzzle.');
    const sheets = sudokuPackSheets(puzzles.map((p) => p.level), perPage, { numbered });
    for (const mode of ['puzzle', 'answer'] as const) {
      sheets.forEach((sheet, s) => {
        const { page, layout } = addPage();
        const results = sheet.puzzles.map((i) => puzzles[i]!.result);
        const fit = drawSudokuSheet(page, layout.box, results, { mode, largePrint, title: heading, ...sheet.labels });
        if (!fit.ok) throw new PdfFitError(`${perPage === 1 ? `Puzzle ${s + 1}` : `Sheet ${s + 1}`}: ${fit.error}`);
        pages.push({ page, content: layout.content, box: layout.box, mode, puzzles: sheet.puzzles });
      });
    }
    return pages;
  }

  if (options.kind === 'maze') {
    const { puzzles, perPage, heading, numbered } = options;
    if (puzzles.length === 0 || puzzles.length % perPage !== 0) {
      throw new Error(`A maze pack needs a whole number of sheets: ${puzzles.length} mazes don’t fill sheets of ${perPage}.`);
    }
    const sheets = Array.from({ length: puzzles.length / perPage }, (_, s) => Array.from({ length: perPage }, (_, i) => s * perPage + i));
    for (const mode of ['puzzle', 'answer'] as const) {
      sheets.forEach((sheet, s) => {
        const { page, layout } = addPage();
        const first = puzzles[sheet[0]!]!;
        const fit = drawMazeSheet(
          page,
          layout.box,
          sheet.map((i) => puzzles[i]!.result),
          {
            mode,
            largePrint,
            minCellSizeIn: first.minCellSizeIn,
            title: heading,
            difficultyLabel: first.level,
            ...((perPage > 1 || numbered) && { firstNumber: sheet[0]! + 1 }),
          },
        );
        if (!fit.ok) throw new PdfFitError(`${perPage === 1 ? `Maze ${s + 1}` : `Sheet ${s + 1}`}: ${fit.error}`);
        pages.push({ page, content: layout.content, box: layout.box, mode, puzzles: sheet });
      });
    }
    return pages;
  }

  if (options.kind === 'sudoku-blank') {
    if (!Number.isInteger(options.pages) || options.pages < 1) throw new Error(`A blank sudoku pack needs at least one page, got ${options.pages}.`);
    for (let p = 0; p < options.pages; p++) {
      const { page, layout } = addPage();
      const fit = drawBlankSudokuSheet(page, layout.box, { count: options.perPage, title: options.heading, largePrint });
      if (!fit.ok) throw new PdfFitError(fit.error);
      pages.push({ page, content: layout.content, box: layout.box, mode: 'puzzle', puzzles: [] });
    }
    return pages;
  }

  const { puzzles, numbered, answers } = options;
  if (puzzles.length === 0) throw new Error('A printable pack needs at least one puzzle.');

  const fullPage = (index: number, mode: PuzzleMode) => {
    const { page, layout } = addPage();
    const { result, title } = puzzles[index]!;
    const fit = drawWordSearch(page, layout.box, result, {
      mode,
      largePrint,
      title,
      ...(numbered && { puzzleNumber: index + 1 }),
      ...(options.answerStyle !== undefined && { answerStyle: options.answerStyle }),
      ...(options.minLetterPt !== undefined && { minLetterPt: options.minLetterPt }),
      ...(options.maxLetterPt !== undefined && { maxLetterPt: options.maxLetterPt }),
      ...(options.minBankPt !== undefined && { minBankPt: options.minBankPt }),
    });
    if (!fit.ok) throw new PdfFitError(`${numbered ? `Puzzle ${index + 1}` : title}: ${fit.error}`);
    pages.push({ page, content: layout.content, box: layout.box, mode, puzzles: [index] });
  };

  puzzles.forEach((_, i) => fullPage(i, 'puzzle'));
  if (answers.layout === 'pages') {
    puzzles.forEach((_, i) => fullPage(i, 'answer'));
    return pages;
  }

  const style = largePrint ? WORD_SEARCH_STYLES.largePrint : WORD_SEARCH_STYLES.standard;
  for (const group of answerKeyPages(puzzles.length, answers.perPage)) {
    const { page, layout } = addPage();
    const heading = layoutHeading(ANSWER_KEY_HEADING, layout.box, { font: style.fonts.heading, ...style.heading });
    if (!heading.ok) throw new PdfFitError(heading.error);
    const h = heading.heading!;
    page.text(h.text, { x: h.x, y: h.baseline, font: h.font, size: h.size });
    const area = { ...layout.box, height: heading.top - layout.box.y };
    // Every key page uses the full page's cells, so the last one's thumbnails match the rest.
    const cells = thumbnailBoxes(area, answers.perPage, { largePrint });
    group.forEach((index, i) => {
      const fit = drawWordSearchThumbnail(page, cells[i]!, puzzles[index]!.result, {
        label: answerKeyLabel(index),
        largePrint,
        ...(options.answerStyle !== undefined && { answerStyle: options.answerStyle }),
      });
      if (!fit.ok) throw new PdfFitError(`${answerKeyLabel(index)}’s answer: ${fit.error} Put fewer answers on each page.`);
    });
    pages.push({ page, content: layout.content, box: layout.box, mode: 'answer', puzzles: group });
  }
  return pages;
}

/** What printablePackFonts needs to know about a pack. */
export type PackFontOptions = Pick<PackCommon, 'largePrint' | 'pageSize' | 'credit'> &
  ({ kind: 'wordsearch'; answers: PrintablePackAnswers } | { kind: 'sudoku' } | { kind: 'sudoku-blank' } | { kind: 'maze' });

/** The fonts a pack uses: the printable's, plus a word search answer key's labels; blank grids only the title and credit. */
export function printablePackFonts(options: PackFontOptions): PdfFontId[] {
  const credit = options.credit ?? creditDefault(options.pageSize);
  if (options.kind === 'sudoku-blank') {
    const ids = new Set<PdfFontId>([(options.largePrint ? SUDOKU_STYLES.largePrint : SUDOKU_STYLES.standard).fonts.heading]);
    if (credit) ids.add(creditFont(options.largePrint));
    return [...ids].sort();
  }
  const ids = new Set(printableFonts(options.kind, { largePrint: options.largePrint, includeAnswerPage: true, credit }));
  if (options.kind === 'wordsearch' && options.answers.layout === 'key') {
    const { heading, letters, answerLetters } = wordSearchThumbnailStyle({ largePrint: options.largePrint }).fonts;
    [heading, letters, answerLetters].forEach((id) => ids.add(id));
  }
  return [...ids].sort();
}

/**
 * The pack as PDF bytes, with its title and subject in the metadata (author, producer and
 * creator: the site). Fonts: pass at least printablePackFonts(...); only those are embedded.
 * Same input and creationDate, same bytes.
 */
export async function exportPrintablePack(
  options: PrintablePackOptions & { title: string; subject?: string; fonts: FontBytes; creationDate?: Date },
): Promise<Uint8Array> {
  const fonts: FontBytes = {};
  for (const id of printablePackFonts(options)) {
    const bytes = options.fonts[id];
    if (!bytes) throw new Error(`Font "${id}" is needed for this printable but wasn't passed.`);
    fonts[id] = bytes;
  }
  const doc = await createDocument({
    title: options.title,
    author: site.name,
    ...(options.subject && { subject: options.subject }),
    fonts,
    ...(options.creationDate && { creationDate: options.creationDate }),
  });
  renderPrintablePack(doc, options);
  return doc.save();
}
