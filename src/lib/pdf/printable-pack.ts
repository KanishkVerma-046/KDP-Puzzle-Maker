import { site } from '@config/site';
import type { WordSearchResult } from '@lib/puzzles';
import { addPageOfSize, createDocument, type PdfDocument } from './document';
import type { FontBytes, PdfFontId } from './fonts';
import { layoutHeading, PdfFitError, type PuzzleMode } from './layout';
import type { Box, PdfPage } from './page';
import { creditDefault, printableFonts, printableLayout, type PrintablePageSize } from './printable-layout';
import { thumbnailBoxes } from './thumbnail';
import {
  drawWordSearch,
  drawWordSearchThumbnail,
  WORD_SEARCH_STYLES,
  wordSearchThumbnailStyle,
  type WordSearchAnswerStyle,
} from './wordsearch';

/*
 * Printable packs: several puzzles in one home-printing PDF, each on its own page, then
 * the answers at the back (the site's ready-made printables, T19). Answers come as full
 * answer pages, one per puzzle in the same order ('pages', what a single printable has),
 * or as an answer key of thumbnails several to a page, each labelled with its puzzle's
 * number ('key'). One puzzle with 'pages' draws exactly what exportPrintable draws.
 * Word search only for now; sudoku and maze sheets join when their printables do (T20, T22).
 */

export interface PrintablePackPuzzle {
  result: WordSearchResult;
  /** The puzzle's title: its heading is "Puzzle 3: Christmas" when numbered, "Christmas" when not. */
  title: string;
}

export type PrintablePackAnswers = { layout: 'pages' } | { layout: 'key'; perPage: number };

export interface PrintablePackOptions {
  kind: 'wordsearch';
  puzzles: readonly PrintablePackPuzzle[];
  /** Number the puzzles ("Puzzle 3", "Solution 3"); the answer key's labels always are. */
  numbered: boolean;
  answers: PrintablePackAnswers;
  pageSize: PrintablePageSize;
  largePrint: boolean;
  /** "Made with <site> · <host>" at the foot of each page. Default: on for Letter and A4. */
  credit?: boolean;
  answerStyle?: WordSearchAnswerStyle;
}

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
  /** Which puzzles (0-based) this page shows. */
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
 * (naming the puzzle) when anything doesn't fit the page.
 */
export function renderPrintablePack(doc: PdfDocument, options: PrintablePackOptions): PackPage[] {
  const { puzzles, numbered, answers, pageSize, largePrint } = options;
  if (puzzles.length === 0) throw new Error('A printable pack needs at least one puzzle.');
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

  const fullPage = (index: number, mode: PuzzleMode) => {
    const { page, layout } = addPage();
    const { result, title } = puzzles[index]!;
    const fit = drawWordSearch(page, layout.box, result, {
      mode,
      largePrint,
      title,
      ...(numbered && { puzzleNumber: index + 1 }),
      ...(options.answerStyle !== undefined && { answerStyle: options.answerStyle }),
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

/** The fonts a pack uses (the printable's, plus the answer key's labels). */
export function printablePackFonts(options: Pick<PrintablePackOptions, 'answers' | 'largePrint' | 'pageSize' | 'credit'>): PdfFontId[] {
  const credit = options.credit ?? creditDefault(options.pageSize);
  const ids = new Set(printableFonts('wordsearch', { largePrint: options.largePrint, includeAnswerPage: true, credit }));
  if (options.answers.layout === 'key') {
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
