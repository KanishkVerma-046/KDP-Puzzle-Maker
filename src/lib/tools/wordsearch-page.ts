import {
  answerMarks,
  cellCentre,
  centredBaseline,
  creditDefault,
  DEFAULT_ANSWER_STYLE,
  fitWordSearch,
  printableLayout,
  shapeFrame,
  SHADES,
  wordSearchSpec,
  type PathCommand,
  type PdfFontId,
  type PrintablePageSize,
  type PuzzleMode,
  type WordSearchAnswerStyle,
} from '@lib/pdf/fit';
import type { ClueMap } from '@lib/clues';
import { characterProblem, printedTitle, shortQuote } from '@lib/printable-text';
import type { WordSearchResult } from '@lib/puzzles';

/*
 * A word search printable page as plain drawing data for the web preview: the same layout
 * the PDF writer draws (printableLayout + fitWordSearch + answerMarks), in SVG coordinates
 * (points, y down). The preview SVG renders this, so it shows the PDF's page: same letters,
 * same placements, same marks.
 */

export interface PageText {
  text: string;
  /** Left end of the baseline, or its centre when `anchor` is 'middle'. */
  x: number;
  y: number;
  size: number;
  font: PdfFontId;
  anchor: 'start' | 'middle';
  /** The PDF's fill: every word search text is black (found letters change weight, not colour). */
  shade: number;
  role: 'heading' | 'letter' | 'word' | 'clue' | 'message' | 'credit';
}

export type PageMark = { shape: 'path'; d: string; width: number } | { shape: 'line'; x1: number; y1: number; x2: number; y2: number; width: number };

export interface WordSearchPage {
  width: number;
  height: number;
  /** The grid's frame, centred on the cells' edge. */
  frame: { x: number; y: number; width: number; height: number; strokeWidth: number };
  /** A shaped grid's edge (an SVG path), drawn in place of the frame's rectangle. */
  outline?: string;
  /** Drawn under the letters, in the answer grey. */
  marks: PageMark[];
  texts: PageText[];
}

export interface WordSearchPageOptions {
  pageSize: PrintablePageSize;
  largePrint: boolean;
  title: string;
  credit: boolean | null;
  mode: PuzzleMode;
  answerStyle?: WordSearchAnswerStyle;
  /** One of several puzzles (a printable pack): "Puzzle 3: Christmas". */
  puzzleNumber?: number;
  /** Jumbo print (`JUMBO_PRINT`): floors for the grid letters and the word bank, as the PDF draws them. */
  minLetterPt?: number;
  maxLetterPt?: number;
  minBankPt?: number;
  /** Clue mode: as the PDF draws it. */
  clues?: ClueMap;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/** PDF path commands (y up) as an SVG path (y down on a page `height` tall). */
export function svgPath(commands: readonly PathCommand[], height: number): string {
  const y = (v: number) => round(height - v);
  return commands
    .map((c) => {
      if (c.op === 'M' || c.op === 'L') return `${c.op}${round(c.x)} ${y(c.y)}`;
      if (c.op === 'C') return `C${round(c.x1)} ${y(c.y1)} ${round(c.x2)} ${y(c.y2)} ${round(c.x)} ${y(c.y)}`;
      return 'Z';
    })
    .join('');
}

/** The page the PDF draws for this puzzle (page 1 puzzle, page 2 answer), or why it doesn't fit. */
export function wordSearchPage(
  result: WordSearchResult,
  { pageSize, largePrint, title, credit, mode, answerStyle = DEFAULT_ANSWER_STYLE, puzzleNumber, minLetterPt, maxLetterPt, minBankPt, clues }: WordSearchPageOptions,
): { ok: true; page: WordSearchPage } | { ok: false; error: string } {
  const page = mode === 'answer' ? 2 : 1;
  const shownTitle = printedTitle(title, largePrint);
  const spec = wordSearchSpec(result, clues);
  // A puzzle made before large print was switched on may hold a word its font can't draw.
  // Clues the fonts can't draw print as nothing; the clue field names them.
  const unfit = spec.words.map((word) => characterProblem(`“${shortQuote(word)}”`, word, largePrint)).find(Boolean)
    ?? (spec.message ? characterProblem('The hidden message', spec.message, largePrint) : null);
  if (unfit) return { ok: false, error: unfit };
  const printable = printableLayout(pageSize, { page, credit: credit ?? creditDefault(pageSize), largePrint });
  const fit = fitWordSearch(printable.box, spec, {
    largePrint,
    mode,
    ...(shownTitle && { title: shownTitle }),
    ...(puzzleNumber !== undefined && { puzzleNumber }),
    ...(minLetterPt !== undefined && { minLetterPt }),
    ...(maxLetterPt !== undefined && { maxLetterPt }),
    ...(minBankPt !== undefined && { minBankPt }),
  });
  if (!fit.ok) return { ok: false, error: fit.error };
  const { layout } = fit;
  const { height } = printable.size;
  const flip = (y: number) => round(height - y);
  const texts: PageText[] = [];

  if (layout.heading) {
    const h = layout.heading;
    texts.push({ text: h.text, x: round(h.x), y: flip(h.baseline), size: h.size, font: h.font, anchor: 'start', shade: SHADES.black, role: 'heading' });
  }
  const found = new Set(mode === 'answer' ? result.placements.flatMap((p) => p.cells.map((c) => `${c.row},${c.col}`)) : []);
  const { fonts } = layout.style;
  result.grid.forEach((row, r) =>
    row.forEach((letter, c) => {
      if (letter === '') return;
      const font = found.has(`${r},${c}`) ? fonts.answerLetters : fonts.letters;
      const centre = cellCentre(layout, r, c);
      texts.push({ text: letter, x: round(centre.x), y: flip(centredBaseline(font, layout.letterSize, centre.y)), size: layout.letterSize, font, anchor: 'middle', shade: SHADES.black, role: 'letter' });
    }),
  );
  if (layout.bank) {
    const bank = layout.bank;
    bank.columns.forEach((column, i) =>
      column.forEach((word, k) => {
        texts.push({ text: word, x: round(bank.columnX[i]!), y: flip(bank.firstBaseline - k * bank.lineHeight), size: bank.size, font: fonts.words, anchor: 'start', shade: SHADES.black, role: 'word' });
      }),
    );
  }
  for (const line of layout.clues?.[mode] ?? []) {
    texts.push({ text: line.text, x: round(line.x), y: flip(line.baseline), size: line.size, font: line.font, anchor: 'start', shade: SHADES.black, role: 'clue' });
  }
  for (const line of layout.message?.[mode] ?? []) {
    texts.push({ text: line.text, x: round(line.x), y: flip(line.baseline), size: line.size, font: line.font, anchor: 'start', shade: SHADES.black, role: 'message' });
  }
  if (printable.credit) {
    const cr = printable.credit;
    texts.push({ text: cr.text, x: round(cr.x), y: flip(cr.baseline), size: cr.size, font: cr.font, anchor: 'start', shade: SHADES.black, role: 'credit' });
  }

  const marks: PageMark[] =
    mode === 'answer'
      ? answerMarks(layout, result.placements, answerStyle).map((m) =>
          m.shape === 'line'
            ? { shape: 'line', x1: round(m.from.x), y1: flip(m.from.y), x2: round(m.to.x), y2: flip(m.to.y), width: m.width }
            : { shape: 'path', d: svgPath(m.path, height), width: m.width },
        )
      : [];

  const { grid } = layout;
  const shape = result.settings?.shape;
  return {
    ok: true,
    page: {
      width: printable.size.width,
      height,
      frame: { x: round(grid.x), y: flip(grid.y + grid.height), width: round(grid.width), height: round(grid.height), strokeWidth: layout.style.frameWidth },
      ...(shape && { outline: svgPath(shapeFrame(layout, shape, result.grid.length), height) }),
      marks,
      texts,
    },
  };
}

export { FONT_WEIGHTS, isLargePrintFont } from './page-fonts';
