import type { ClueMap } from '@lib/clues';
import { site } from '@config/site';
import type { MazeResult, SudokuResult, WordSearchResult } from '@lib/puzzles';
import { addPageOfSize, createDocument, type PdfDocument } from './document';
import type { FontBytes } from './fonts';
import { PdfFitError, type PuzzleMode } from './layout';
import { drawMazeSheet } from './maze-sheet';
import type { Box, PdfPage } from './page';
import { creditDefault, printableFonts, printableLayout, type PrintablePageSize } from './printable-layout';
import { drawSudokuSheet } from './sudoku-sheet';
import { drawWordSearch, type WordSearchAnswerStyle } from './wordsearch';

export {
  creditDefault,
  creditText,
  HOME_MARGIN_IN,
  HOME_PAGE_SIZES,
  isHomeSize,
  printableFonts,
  printableLayout,
} from './printable-layout';
export type { PrintableKind, PrintableLayout, PrintablePageSize } from './printable-layout';

/*
 * Single-page printables: one puzzle on a page (or a sudoku or maze sheet of up to 6),
 * optionally its answer on a second page (a sheet's answer page mirrors it).
 * Letter and A4 are home-printing sizes with 0.5 in margins all round (not KDP rules,
 * so they live here); a KDP trim id uses that trim and its content box, as in a book.
 * An optional credit line sits at the bottom; generated puzzles never need attribution.
 */

export type PrintableInput =
  /** `clues` (by grid form): clue mode, the clues print instead of the word bank. */
  | { kind: 'wordsearch'; result: WordSearchResult; answerStyle?: WordSearchAnswerStyle; clues?: ClueMap }
  /** 1, 2, 4 or 6 puzzles on the page (a classroom sheet); the answer page shows them all. */
  | { kind: 'sudoku'; results: readonly SudokuResult[]; difficultyLabel?: string }
  /** 1, 2, 4 or 6 mazes of one size on the page; the answer page shows them all solved. */
  | { kind: 'maze'; results: readonly MazeResult[]; minCellSizeIn: number; difficultyLabel?: string };

export interface PrintableOptions {
  pageSize: PrintablePageSize;
  includeAnswerPage: boolean;
  largePrint: boolean;
  title?: string;
  /** "Made with <site> · <host>" at the foot of each page. Default: on for Letter and A4, off for KDP trims. */
  credit?: boolean;
}


function drawPuzzle(page: PdfPage, box: Box, input: PrintableInput, mode: PuzzleMode, { largePrint, title }: PrintableOptions) {
  const common = { mode, largePrint, ...(title !== undefined && { title }) };
  if (input.kind === 'wordsearch') {
    return drawWordSearch(page, box, input.result, { ...common, ...(input.answerStyle !== undefined && { answerStyle: input.answerStyle }), ...(input.clues !== undefined && { clues: input.clues }) });
  }
  if (input.kind === 'sudoku') {
    return drawSudokuSheet(page, box, input.results, { ...common, ...(input.difficultyLabel !== undefined && { difficultyLabel: input.difficultyLabel }) });
  }
  return drawMazeSheet(page, box, input.results, {
    ...common,
    minCellSizeIn: input.minCellSizeIn,
    ...(input.difficultyLabel !== undefined && { difficultyLabel: input.difficultyLabel }),
  });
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
