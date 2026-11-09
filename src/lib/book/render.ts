import { getTrim } from '@lib/kdp';
import {
  addPage,
  ANSWER_SHADE,
  centredBaseline,
  createDocument,
  drawAnswerThumbnail,
  fontMetrics,
  measureText,
  PdfFitError,
  renderMaze,
  renderSudoku,
  renderWordSearch,
  wordSearchSpec,
  type FontBytes,
  type MazeLayout,
  type PdfDocument,
  type PdfFontId,
  type PdfPage,
  type SudokuLayout,
  type WordSearchLayout,
} from '@lib/pdf';
import { DEFAULT_ANSWER_STYLE } from '@lib/pdf/fit';
import type { PuzzleItem } from '@lib/workers/protocol';
import { MAZE_EXAMPLE, WORD_SEARCH_EXAMPLE } from './examples';
import {
  layoutBelongsToPage,
  layoutCopyrightPage,
  layoutHowToPlayPage,
  layoutNotesPage,
  layoutTitlePage,
  sudokuBoxDigits,
  type ExampleFigure,
  type PageDrawing,
  type PageDrawingResult,
} from './front-matter';
import { bookOrder, jobLabels, jobSections } from './jobs';
import { bookSudokuSizes, fitPuzzleSlot, solutionSlotOptions, type BookLayout, type BookPage, type BookSlot, type PuzzleContent } from './layout';
import { bookSizePhrase, type BookSpec } from './spec';

/*
 * The book renderer: a BookLayout (layoutBook) and its puzzles (the worker job's results,
 * keyed by item label) → the interior PDF. Every page is the layout's page: the same size,
 * the same boxes and slots, each puzzle drawn from its own slot's fit check, each page
 * number where the layout put it. Pure TypeScript over the PDF writer, so it runs in the
 * PDF worker (T15b); every drawing call goes through PdfPage's KDP guards.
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

/** What the slot's fit check needs from the made puzzle. */
function contentOf(item: PuzzleItem): PuzzleContent {
  switch (item.kind) {
    case 'wordsearch':
      return { words: wordSearchSpec(item.result).words };
    case 'sudoku':
      return { level: item.result.rating.difficulty };
    case 'maze':
      return { exitSide: item.result.openings[1].side };
  }
}

/** A puzzle in its slot, drawn from the slot's own fit check (the layout's). */
function drawPuzzle(page: PdfPage, spec: BookSpec, slot: BookSlot, item: PuzzleItem): void {
  const fit = fitPuzzleSlot(spec, slot, contentOf(item));
  if (!fit.ok) throw new PdfFitError(`${slot.label} doesn’t fit its place on the page: ${fit.error}`);
  switch (item.kind) {
    case 'wordsearch':
      return renderWordSearch(page, fit.layout as WordSearchLayout, item.result, { mode: 'puzzle', gridLines: false, answerStyle: DEFAULT_ANSWER_STYLE });
    case 'sudoku':
      return renderSudoku(page, fit.layout as SudokuLayout, item.result, 'puzzle');
    case 'maze':
      return renderMaze(page, fit.layout as MazeLayout, item.result, 'puzzle');
  }
}

function drawSolution(page: PdfPage, spec: BookSpec, slot: BookSlot, item: PuzzleItem): void {
  const options = solutionSlotOptions(spec, slot);
  const fit = drawAnswerThumbnail(item.kind, page, slot.box, item.result as never, options);
  if (!fit.ok) throw new PdfFitError(`The solution to ${slot.label} doesn’t fit its place on the page: ${fit.error}`);
}

function drawFigure(page: PdfPage, figure: ExampleFigure): void {
  if (figure.type === 'wordsearch') {
    renderWordSearch(page, figure.layout, WORD_SEARCH_EXAMPLE, { mode: 'answer', gridLines: false, answerStyle: figure.answerStyle });
  } else if (figure.type === 'maze') {
    renderMaze(page, figure.layout, MAZE_EXAMPLE, 'answer');
  } else {
    const { grid, cell, digitSize, thin, thick, fonts, example } = figure.layout;
    for (let k = 1; k < Math.max(example.boxRows, example.boxCols); k++) {
      if (k < example.boxCols) page.line({ x: grid.x + k * cell, y: grid.y }, { x: grid.x + k * cell, y: grid.y + grid.height }, { width: thin });
      if (k < example.boxRows) page.line({ x: grid.x, y: grid.y + k * cell }, { x: grid.x + grid.width, y: grid.y + k * cell }, { width: thin });
    }
    page.rect(grid, { stroke: { width: thick } });
    for (const { digit, answer, centre } of sudokuBoxDigits(figure.layout)) {
      const font = answer ? fonts.answers : fonts.givens;
      const text = String(digit);
      const x = centre.x - measureText(fontMetrics(font), text, digitSize) / 2;
      const y = centredBaseline(font, digitSize, centre.y);
      page.text(text, { x, y, font, size: digitSize, ...(answer && { shade: ANSWER_SHADE, role: 'answer' as const }) });
    }
  }
}

function drawPageDrawing(page: PdfPage, drawing: PageDrawing): void {
  for (const r of drawing.rules) page.line(r.from, r.to, { width: r.width, shade: r.shade });
  if (drawing.figure) drawFigure(page, drawing.figure);
  for (const t of drawing.texts) page.text(t.text, { x: t.x, y: t.baseline, font: t.font, size: t.size, ...(t.role && { role: t.role }) });
}

function must(result: PageDrawingResult): PageDrawing {
  if (!result.ok) throw new PdfFitError(result.error);
  return result;
}

/** The puzzle a drawing error came from: its item label ("s2-p17"), seed and shown label. */
export interface BookPuzzleRef {
  label: string;
  seed: number;
  shown: string;
}

/** Errors thrown while drawing a puzzle or solution carry its `puzzle` (bug reports need the seed). */
export const puzzleOfError = (error: unknown): BookPuzzleRef | undefined =>
  typeof error === 'object' && error !== null && 'puzzle' in error ? (error as { puzzle: BookPuzzleRef }).puzzle : undefined;

/** Draws a slot's puzzle; an error keeps its class and gains the puzzle it came from. */
function withPuzzle(slot: BookSlot, puzzles: PuzzleItem[][], draw: (item: PuzzleItem) => void): void {
  const item = puzzles[slot.section]![slot.index]!;
  try {
    draw(item);
  } catch (error) {
    if (typeof error === 'object' && error !== null && !('puzzle' in error)) Object.assign(error, { puzzle: { label: item.label, seed: item.seed, shown: slot.label } });
    throw error;
  }
}

/** One page of the book: whatever its kind draws, then its page number. */
function drawPage(page: PdfPage, layout: BookLayout, p: BookPage, puzzles: PuzzleItem[][], year: number): void {
  const { spec } = layout;
  const where = `in ${bookSizePhrase(spec)}`;
  switch (p.kind) {
    case 'title':
      drawPageDrawing(page, must(layoutTitlePage(spec, p.body, where)));
      break;
    case 'copyright':
      drawPageDrawing(page, must(layoutCopyrightPage(spec, p.body, year, where)));
      break;
    case 'belongs-to':
      drawPageDrawing(page, must(layoutBelongsToPage(p.body, spec.largePrint, where)));
      break;
    case 'how-to-play': {
      const answerStyle = spec.sections.find((s) => s.type === 'wordsearch')?.answerStyle ?? DEFAULT_ANSWER_STYLE;
      drawPageDrawing(page, must(layoutHowToPlayPage(p.type!, p.body, { largePrint: spec.largePrint, answerStyle, sudokuSizes: bookSudokuSizes(spec) }, where)));
      break;
    }
    case 'puzzles':
      for (const slot of p.slots) withPuzzle(slot, puzzles, (item) => drawPuzzle(page, spec, slot, item));
      break;
    case 'solutions':
      if (p.heading) page.text(p.heading.text, { x: p.heading.x, y: p.heading.baseline, font: p.heading.font, size: p.heading.size });
      for (const slot of p.slots) withPuzzle(slot, puzzles, (item) => drawSolution(page, spec, slot, item));
      break;
    case 'blank':
      if (spec.blankPageStyle === 'notes') drawPageDrawing(page, layoutNotesPage(p.body, spec.largePrint));
      break;
  }
  const n = p.pageNumber;
  if (n) page.text(n.text, { x: n.x, y: n.baseline, font: n.font, size: n.size });
}

/**
 * Draws the book's pages into `doc` one at a time, in order, yielding each. Refuses a
 * layout with errors (they stop the PDF); throws if a puzzle is missing or doesn't fit.
 * `year` fills the copyright page's {year}.
 */
function* drawPages(doc: PdfDocument, layout: BookLayout, results: BookResults, { year }: { year: number }): Generator<PdfPage> {
  const error = layout.issues.find((i) => i.severity === 'error');
  if (error) throw new Error(`This book can’t be made yet: ${error.message}`);
  const puzzles = placePuzzles(layout.spec, results);
  const size = { trim: getTrim(layout.spec.trim), bleed: layout.spec.bleed };
  for (const p of layout.pages) {
    const page = addPage(doc, size);
    drawPage(page, layout, p, puzzles, year);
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
  for (const id of bookFonts(spec)) {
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
