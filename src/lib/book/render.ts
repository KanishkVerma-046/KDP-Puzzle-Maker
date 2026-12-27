import { getTrim } from '@lib/kdp';
import { addPage, createDocument, type FontBytes, type PdfDocument, type PdfFontId, type PdfPage } from '@lib/pdf';
import { DisplayList } from '@lib/pdf/display-list';
import type { PuzzleItem } from '@lib/workers/protocol';
import { bookOrder, jobLabels, jobSections } from './jobs';
import type { BookLayout, BookSlot } from './layout';
import { drawBookPage, type BookPuzzleRef } from './page-drawing';
import type { BookSpec } from './spec';

export type { BookPuzzleRef } from './page-drawing';

/*
 * The book renderer: a BookLayout (layoutBook) and its puzzles (the worker job's results,
 * keyed by item label) → the interior PDF. Every page is the layout's page: the same size,
 * the same boxes and slots, each puzzle drawn from its own slot's fit check, each page
 * number where the layout put it. Each page is drawn as a display list (`drawBookPage`,
 * shared with the builder's preview) and replayed onto its PDF page, so every drawing call
 * still goes through PdfPage's KDP guards. Runs in the PDF worker (T15b).
 */

/** The job's results by item label ("s2-p17"). */
export type BookResults = Readonly<Record<string, PuzzleItem>>;

export const resultsByLabel = (items: readonly PuzzleItem[]): BookResults => Object.fromEntries(items.map((item) => [item.label, item]));

/** The fonts a book uses: Geist, or Atkinson Hyperlegible in large print. Only these are embedded. */
export const bookFonts = (spec: Pick<BookSpec, 'largePrint'>): PdfFontId[] =>
  spec.largePrint ? ['atkinson-bold', 'atkinson-regular'] : ['geist-medium', 'geist-regular', 'geist-semibold'];

/** Each section's puzzles in book order (an easiest-first sudoku section sorted by rating). */
function placePuzzles(spec: BookSpec, results: BookResults): PuzzleItem[][] {
  const items = jobLabels(spec).map((label) => {
    const item = results[label];
    if (!item) throw new Error(`The puzzle “${label}” is missing: make the book’s puzzles first.`);
    return item;
  });
  const sections = jobSections(spec);
  for (const { first, count, type } of sections) {
    const wrong = items.slice(first, first + count).find((item) => item.kind !== type);
    if (wrong) throw new Error(`The puzzle “${wrong.label}” is a ${wrong.kind}, not a ${type}.`);
  }
  return bookOrder({ sections }, items).map((order) => order.map((i) => items[i]!));
}

/** Errors thrown while drawing a puzzle or solution carry its `puzzle` (bug reports need the seed). */
export const puzzleOfError = (error: unknown): BookPuzzleRef | undefined =>
  typeof error === 'object' && error !== null && 'puzzle' in error ? (error as { puzzle: BookPuzzleRef }).puzzle : undefined;

/**
 * Draws the book's pages into `doc` one at a time, in order, yielding each. Refuses a
 * layout with errors (they stop the PDF); throws if a puzzle is missing or doesn't fit.
 * `year` fills the copyright page's {year}.
 */
function* drawPages(doc: PdfDocument, layout: BookLayout, results: BookResults, { year }: { year: number }): Generator<PdfPage> {
  const error = layout.issues.find((i) => i.severity === 'error');
  if (error) throw new Error(`This book can’t be made yet: ${error.message}`);
  const puzzles = placePuzzles(layout.spec, results);
  const puzzle = (slot: BookSlot) => puzzles[slot.section]![slot.index]!;
  const size = { trim: getTrim(layout.spec.trim), bleed: layout.spec.bleed };
  for (const p of layout.pages) {
    const page = addPage(doc, size);
    // One drawing, two outputs (T24): the page's display list, replayed onto the PDF page.
    const list = new DisplayList(page.width, page.height);
    drawBookPage(list, layout, p, { year, puzzle });
    list.replay(page);
    yield page;
  }
}

/** Draws every page of the book into `doc`, in order, and returns them (see drawPages). */
export const drawBook = (doc: PdfDocument, layout: BookLayout, results: BookResults, options: { year: number }): PdfPage[] => [...drawPages(doc, layout, results, options)];

export interface RenderBookOptions {
  /** The PDF fonts' bytes; at least bookFonts(spec). */
  fonts: FontBytes;
  /** Creation date and the copyright {year}. Pass a fixed one for byte-identical output. Default: now. */
  creationDate?: Date;
  /** Record each page's drawn elements (tests). */
  record?: boolean;
  /**
   * Called after each page is drawn, with the pages done and the total; awaited, so it can
   * yield to the event loop, and a throw (a cancel) stops the book there.
   */
  onPage?: (done: number, total: number) => void | Promise<void>;
}

/** Makes the document: title and author metadata, the book's fonts embedded (subset) once. */
export async function createBookDocument(layout: BookLayout, { fonts, creationDate = new Date(), record = false }: RenderBookOptions): Promise<PdfDocument> {
  const { spec } = layout;
  const needed: FontBytes = {};
  for (const id of [...bookFonts(spec), ...(layout.face ? [layout.face] : [])]) {
    const bytes = fonts[id];
    if (!bytes) throw new Error(`Font “${id}” is needed for this book but wasn’t passed.`);
    needed[id] = bytes;
  }
  return createDocument({ title: spec.title.trim() || 'Puzzle Book', author: spec.author.trim(), creationDate, fonts: needed, record });
}

/** The interior PDF of a laid-out book. Same layout, results and creation date: the same bytes. */
export async function renderBook(layout: BookLayout, results: BookResults, options: RenderBookOptions): Promise<Uint8Array> {
  const creationDate = options.creationDate ?? new Date();
  const doc = await createBookDocument(layout, { ...options, creationDate });
  const total = layout.pages.length;
  let done = 0;
  for (const _ of drawPages(doc, layout, results, { year: creationDate.getUTCFullYear() })) await options.onPage?.(++done, total);
  return doc.save();
}
