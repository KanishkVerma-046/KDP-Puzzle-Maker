import type { ClueMap } from '@lib/clues';
import { site } from '@config/site';
import type { CrosswordResult, FillinResult, MazeResult, NonogramResult, ScrambleResult, SudokuResult, WordSearchResult } from '@lib/puzzles';
import { addPageOfSize, createDocument, type PdfDocument } from './document';
import { crosswordDrawer } from './crossword';
import { drawFillinSheet } from './fillin';
import { drawNonogramSheet } from './nonogram';
import type { FontBytes } from './fonts';
import { PdfFitError, type PuzzleMode } from './layout';
import { drawMazeSheet } from './maze-sheet';
import type { Box, PdfPage } from './page';
import { creditDefault, printableFonts, printableLayout, type PrintablePageSize } from './printable-layout';
import { drawScrambleSheet, scrambleSheets, type ScrambleHint } from './scramble';
import type { SheetCount } from './sheet';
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
 * optionally its answer on a second page (a sheet's answer page mirrors it). A set of word
 * scrambles, number fill-ins, crosswords or nonograms runs over as many pages as it needs, then as many answer pages.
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
  | { kind: 'maze'; results: readonly MazeResult[]; minCellSizeIn: number; difficultyLabel?: string }
  /** Word scrambles of one list, `perPage` (1, 2, 4 or 6) to a page. `clues` by grid form, with the clue hint. */
  | { kind: 'scramble'; results: readonly ScrambleResult[]; perPage: SheetCount; answerLines: boolean; hint: ScrambleHint; clues?: ClueMap }
  /** Number fill-ins of one grid size, `perPage` (1, 2, 4 or 6) to a page. */
  | { kind: 'fillin'; results: readonly FillinResult[]; perPage: SheetCount }
  /** Crosswords of one word list, `perPage` (1, 2 or 4) to a page. `clues` by grid form. */
  | { kind: 'crossword'; results: readonly CrosswordResult[]; perPage: SheetCount; clues: ClueMap }
  /** Nonograms of one grid size, `perPage` (1, 2, 4 or 6) to a page. */
  | { kind: 'nonogram'; results: readonly NonogramResult[]; perPage: SheetCount };

export interface PrintableOptions {
  pageSize: PrintablePageSize;
  includeAnswerPage: boolean;
  largePrint: boolean;
  title?: string;
  /** "Made with <site> · <host>" at the foot of each page. Default: on for Letter and A4, off for KDP trims. */
  credit?: boolean;
}


type OnePage = Exclude<PrintableInput, { kind: 'scramble' | 'fillin' | 'crossword' | 'nonogram' }>;

function drawPuzzle(page: PdfPage, box: Box, input: OnePage, mode: PuzzleMode, { largePrint, title }: PrintableOptions) {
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
  // One page a mode, but the puzzles of a set can run over several.
  const sheets = options.kind === 'scramble' || options.kind === 'fillin' || options.kind === 'crossword' || options.kind === 'nonogram' ? scrambleSheets(options.results.length, options.perPage) : 1;
  const pages = modes.flatMap((mode) => Array.from({ length: sheets }, (_, sheet) => ({ mode, sheet })));
  const crossword = options.kind === 'crossword' ? crosswordDrawer(options) : null;
  return pages.map(({ mode, sheet }, i) => {
    // Odd and even pages have their gutter on opposite sides.
    const layout = printableLayout(options.pageSize, { page: ((i % 2) + 1) as 1 | 2, credit, largePrint: options.largePrint });
    const page = addPageOfSize(doc, layout.size);
    const fit =
      options.kind === 'scramble'
        ? drawScrambleSheet(page, layout.box, { ...options, answerPage: options.includeAnswerPage }, mode, sheet)
        : options.kind === 'fillin'
          ? drawFillinSheet(page, layout.box, options, mode, sheet)
          : options.kind === 'nonogram'
            ? drawNonogramSheet(page, layout.box, options, mode, sheet)
          : options.kind === 'crossword'
            ? crossword!(page, layout.box, mode, sheet)
            : drawPuzzle(page, layout.box, options, mode, options);
    if (!fit.ok) throw new PdfFitError(fit.error);
    if (layout.credit) {
      const { text, font, size, x, baseline } = layout.credit;
      page.text(text, { x, y: baseline, font, size, role: 'credit' });
    }
    return { page, box: layout.box, content: layout.content };
  });
}

const KIND_NAMES = { wordsearch: 'Word search', sudoku: 'Sudoku', maze: 'Maze', scramble: 'Word scramble', fillin: 'Number fill-in', crossword: 'Crossword', nonogram: 'Nonogram' } as const;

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
