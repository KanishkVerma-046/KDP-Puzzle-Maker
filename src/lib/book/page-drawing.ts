import { getTrim } from '@lib/kdp';
import { renderCrosswordGrid, renderCrosswordSlot, type CrosswordSlotLayout } from '@lib/pdf/crossword';
import { DisplayList } from '@lib/pdf/display-list';
import { renderFillinGrid, renderFillinPage, type FillinPageLayout } from '@lib/pdf/fillin';
import { fontMetrics } from '@lib/pdf/fonts';
import { ANSWER_SHADE } from '@lib/pdf/guards';
import { centredBaseline, PdfFitError } from '@lib/pdf/layout';
import { renderMaze, type MazeLayout } from '@lib/pdf/maze';
import { pageSizePt } from '@lib/pdf/page-size';
import { renderScramblePage, scramblePool, type ScramblePageLayout } from '@lib/pdf/scramble';
import { sellerHeading } from '@lib/pdf/seller-font';
import { renderSudoku, type SudokuLayout } from '@lib/pdf/sudoku';
import type { DrawSurface } from '@lib/pdf/surface';
import { measureText } from '@lib/pdf/text';
import { drawAnswerThumbnail } from '@lib/pdf/thumbnail';
import { DEFAULT_ANSWER_STYLE, renderWordSearch, wordSearchSpec, type WordSearchLayout } from '@lib/pdf/wordsearch';
import type { PuzzleItem } from '@lib/workers/protocol';
import { CROSSWORD_EXAMPLE, FILLIN_EXAMPLE, MAZE_EXAMPLE, SCRAMBLE_EXAMPLE, WORD_SEARCH_EXAMPLE } from './examples';
import {
  layoutBelongsToPage,
  layoutCopyrightPage,
  layoutDividerPage,
  layoutHowToPlayPage,
  layoutNotesPage,
  layoutTitlePage,
  sudokuBoxDigits,
  type ExampleFigure,
  type PageDrawing,
  type PageDrawingResult,
} from './front-matter';
import { drawBorder, drawHeadingMark, type MarkedHeading } from './page-style';
import { bookSudokuSizes, dividerText, fitPuzzleSlot, solutionSlotOptions, type BookLayout, type BookPage, type BookSlot, type PuzzleContent } from './layout';
import { bookClueMode, scrambleCluesOf } from './sections';
import { bookSizePhrase, type BookSpec, type ScrambleSectionSpec } from './spec';

/*
 * One book page as drawing calls (T24: one drawing, two outputs). `drawBookPage` draws a
 * layout page onto any surface: `renderBook` records it in a DisplayList and replays that
 * onto the PDF page; the builder's preview writes the same list as SVG. Pure TypeScript
 * with no pdf-lib (only leaf modules of `@lib/pdf`), so the preview runs it on the main
 * thread. Rules in docs/book.md ("Rendering").
 */

/** The made puzzle for a slot (its book-order place), or undefined while it isn't made yet (the preview). */
export type SlotPuzzle = (slot: BookSlot) => PuzzleItem | undefined;

export interface DrawBookPageOptions {
  /** The copyright page's {year}. */
  year: number;
  puzzle: SlotPuzzle;
}

/** What the page drew: slots left empty because their puzzle wasn't there (never in a PDF). */
export interface DrawnBookPage {
  missing: BookSlot[];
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
    case 'scramble':
      // The whole list: the sizes come from it, as in the layout's own check.
      return { words: item.result.settings.words };
    case 'fillin':
      // Sized from the section's grid size alone.
      return {};
    case 'crossword':
      return { crossword: item.result };
  }
}

/** A puzzle in its slot, drawn from the slot's own fit check (the layout's). */
function drawPuzzle(page: DrawSurface, { spec, face }: BookLayout, slot: BookSlot, item: PuzzleItem, mark: Mark): void {
  const fit = fitPuzzleSlot(spec, slot, contentOf(item));
  if (!fit.ok) throw new PdfFitError(`${slot.label} doesn’t fit its place on the page: ${fit.error}`);
  const { heading } = fit.layout as { heading: MarkedHeading | null };
  if (heading) mark(heading);
  // The mark keeps the built-in heading's place; a seller font's heading is set within it.
  const own = face && heading ? sellerHeading(face, heading, slot.box, spec.largePrint) : null;
  const layout = own ? { ...fit.layout, heading: own } : fit.layout;
  switch (item.kind) {
    case 'wordsearch':
      return renderWordSearch(page, layout as WordSearchLayout, item.result, { mode: 'puzzle', gridLines: false, answerStyle: DEFAULT_ANSWER_STYLE });
    case 'sudoku':
      return renderSudoku(page, layout as SudokuLayout, item.result, 'puzzle');
    case 'maze':
      return renderMaze(page, layout as MazeLayout, item.result, 'puzzle');
    case 'crossword':
      return renderCrosswordSlot(page, layout as CrosswordSlotLayout, item.result);
    case 'fillin':
      return renderFillinPage(page, layout as FillinPageLayout, [item.result], 'puzzle');
    case 'scramble': {
      const section = spec.sections[slot.section] as ScrambleSectionSpec;
      const pool = scramblePool(item.result.settings.words, section.hint, scrambleCluesOf(section));
      return renderScramblePage(page, layout as ScramblePageLayout, [item.result], pool, 'puzzle');
    }
  }
}

function drawSolution(page: DrawSurface, spec: BookSpec, slot: BookSlot, item: PuzzleItem): void {
  const options = solutionSlotOptions(spec, slot);
  const fit = drawAnswerThumbnail(item.kind, page, slot.box, item.result as never, options);
  if (!fit.ok) throw new PdfFitError(`The solution to ${slot.label} doesn’t fit its place on the page: ${fit.error}`);
}

function drawFigure(page: DrawSurface, figure: ExampleFigure): void {
  if (figure.type === 'wordsearch') {
    renderWordSearch(page, figure.layout, WORD_SEARCH_EXAMPLE, { mode: 'answer', gridLines: false, answerStyle: figure.answerStyle });
  } else if (figure.type === 'maze') {
    renderMaze(page, figure.layout, MAZE_EXAMPLE, 'answer');
  } else if (figure.type === 'crossword') {
    renderCrosswordGrid(page, CROSSWORD_EXAMPLE, { ...figure.layout, mode: 'answer' });
  } else if (figure.type === 'fillin') {
    renderFillinGrid(page, FILLIN_EXAMPLE, { ...figure.layout, mode: 'answer' });
  } else if (figure.type === 'scramble') {
    const { size, font, answerFont, letters, line, answer } = figure.layout;
    page.text(SCRAMBLE_EXAMPLE.scrambled, { x: letters.x, y: letters.y, font, size });
    page.line(line.from, line.to, { width: 0.75 });
    page.text(SCRAMBLE_EXAMPLE.word, { x: answer.x, y: answer.y, font: answerFont, size, shade: ANSWER_SHADE, role: 'answer' });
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

/** A page style's mark under a heading; nothing without a style. */
type Mark = (heading: MarkedHeading) => void;

function drawPageDrawing(page: DrawSurface, drawing: PageDrawing, mark: Mark): void {
  if (drawing.heading) mark(drawing.heading);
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
  /** "Section 2 (Animals)", when the label alone doesn't say (a filler failure). */
  section?: string;
}

/** Draws a slot's puzzle; an error keeps its class and gains the puzzle it came from. */
function withPuzzle(slot: BookSlot, item: PuzzleItem, draw: (item: PuzzleItem) => void): void {
  try {
    draw(item);
  } catch (error) {
    if (typeof error === 'object' && error !== null && !('puzzle' in error)) Object.assign(error, { puzzle: { label: item.label, seed: item.seed, shown: slot.label } });
    throw error;
  }
}

/**
 * One page of the book onto `page`: whatever its kind draws, then its page number. A slot
 * whose puzzle `puzzle(slot)` doesn't return is left empty and listed in `missing` (the
 * PDF never has one: renderBook checks every puzzle first).
 */
export function drawBookPage(page: DrawSurface, layout: BookLayout, p: BookPage, { year, puzzle }: DrawBookPageOptions): DrawnBookPage {
  const { spec, face } = layout;
  const where = `in ${bookSizePhrase(spec)}`;
  const missing: BookSlot[] = [];
  // Minimum margins leave no room for a style: the layout says so and nothing is drawn.
  const style = spec.margins === 'recommended' ? spec.pageStyle : undefined;
  if (style && (p.kind !== 'blank' || spec.blankPageStyle === 'notes')) drawBorder(page, style, p.content);
  const mark: Mark = (heading) => style && drawHeadingMark(page, style, heading);
  const front = (drawing: PageDrawing) => drawPageDrawing(page, drawing, mark);
  const slots = (draw: (slot: BookSlot, item: PuzzleItem) => void) => {
    for (const slot of p.slots) {
      const item = puzzle(slot);
      if (item) withPuzzle(slot, item, (made) => draw(slot, made));
      else missing.push(slot);
    }
  };
  switch (p.kind) {
    case 'title':
      front(must(layoutTitlePage(spec, p.body, where, face)));
      break;
    case 'copyright':
      front(must(layoutCopyrightPage(spec, p.body, year, where, face)));
      break;
    case 'belongs-to':
      front(must(layoutBelongsToPage(p.body, spec.largePrint, where, face)));
      break;
    case 'how-to-play': {
      const answerStyle = spec.sections.find((s) => s.type === 'wordsearch')?.answerStyle ?? DEFAULT_ANSWER_STYLE;
      front(must(layoutHowToPlayPage(p.type!, p.body, { largePrint: spec.largePrint, answerStyle, sudokuSizes: bookSudokuSizes(spec), solutions: spec.solutions.include, clues: bookClueMode(spec.sections) }, where, face)));
      break;
    }
    case 'divider':
      front(must(layoutDividerPage(dividerText(spec, p.section!), p.body, spec.largePrint, where, face)));
      break;
    case 'puzzles':
      slots((slot, item) => drawPuzzle(page, layout, slot, item, mark));
      break;
    case 'solutions':
      if (p.heading) mark(p.heading);
      if (p.heading) {
        const h = (face && sellerHeading(face, p.heading, p.body, spec.largePrint)) || p.heading;
        page.text(h.text, { x: h.x, y: h.baseline, font: h.font, size: h.size });
      }
      slots((slot, item) => drawSolution(page, spec, slot, item));
      break;
    case 'blank':
      if (spec.blankPageStyle === 'notes') front(layoutNotesPage(p.body, spec.largePrint, face));
      break;
  }
  const n = p.pageNumber;
  if (n) page.text(n.text, { x: n.x, y: n.baseline, font: n.font, size: n.size });
  return { missing };
}

/** The book's PDF page size in points (trim, plus bleed when the book has it). */
export const bookPageSize = (spec: Pick<BookSpec, 'trim' | 'bleed'>): { width: number; height: number } => pageSizePt({ trim: getTrim(spec.trim), bleed: spec.bleed });

/** A page as its display list: what the PDF page draws, for the PDF writer or the SVG preview. */
export function bookPageList(layout: BookLayout, p: BookPage, options: DrawBookPageOptions): DrawnBookPage & { list: DisplayList } {
  const { width, height } = bookPageSize(layout.spec);
  const list = new DisplayList(width, height);
  const { missing } = drawBookPage(list, layout, p, options);
  return { list, missing };
}
