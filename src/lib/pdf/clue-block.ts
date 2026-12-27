import { fontMetrics, type FontMetrics, type PdfFontId } from './fonts';
import { wrap, type MessageLine } from './message-block';
import { measureText } from './text';

/*
 * The numbered clues under a word search in clue mode (R17), in place of the word bank: the
 * clue on the puzzle page, the word and its clue on the answer page. Entries keep the order
 * of the word list and read down up to three columns. Long clues wrap; a single word wider
 * than a whole line is cut rather than left to overflow. Both pages are measured and the
 * taller height kept, so the answer page mirrors the puzzle page.
 */

export interface ClueEntry {
  /** As printed on the answer page. */
  word: string;
  clue: string;
}

export interface ClueList {
  entries: readonly ClueEntry[];
  /**
   * How many of `entries` a puzzle takes, when it isn't all of them: the height is then the
   * most any choice of that many could need (a book's fit check, before the puzzles exist).
   */
  pick?: number;
}

export interface ClueBlock {
  /** Points the block takes under the grid, gap included. */
  height: number;
  /** Lines of each page, with the block's top at `top`. */
  place(top: number): { puzzle: MessageLine[]; answer: MessageLine[] };
}

const MAX_COLUMNS = 3;
/** Narrowest column, as a multiple of the text size. */
const MIN_COLUMN = 10;
const LEADING = 1.3;
/** Space after each entry, and above the block, as shares of the text size. */
const BETWEEN = 0.25;
const GAP = { page: 1.2, tight: 0.6 } as const;
const COLUMN_GAP = 1.5;

/** A clue or word the font can't draw prints as nothing: the checks report it first. */
const printable = (font: FontMetrics, text: string) => ([...text].every((ch) => ch === ' ' || font.has(ch)) ? text : '');

interface Column {
  lines: string[][];
  heights: number[];
}

interface Laid {
  columns: number;
  columnWidth: number;
  indent: number;
  height: number;
  split: Column[];
}

/** The entries in as few points of height as one to three columns allow (ties: fewer columns). */
function layPage(metrics: FontMetrics, texts: readonly string[], pick: number, size: number, width: number): Laid {
  const line = size * Math.max(LEADING, metrics.ascent - metrics.descent);
  const indent = measureText(metrics, `${pick}. `, size);
  let best: Laid | null = null;
  for (let columns = 1; columns <= Math.min(MAX_COLUMNS, pick); columns++) {
    const columnWidth = (width - (columns - 1) * size * COLUMN_GAP) / columns;
    const textWidth = columnWidth - indent;
    if (columns > 1) {
      if (columnWidth < size * MIN_COLUMN) break;
      if (texts.some((t) => t.split(' ').some((word) => measureText(metrics, word, size) > textWidth))) continue;
    }
    const lines = texts.map((t) => (t ? wrap(metrics, t.split(' '), size, textWidth, ' ') : ['']));
    const heights = lines.map((l) => l.length * line + size * BETWEEN);
    const rows = Math.ceil(pick / columns);
    const split: Column[] = [];
    let height: number;
    if (pick < texts.length) {
      // Any choice: the tallest column can't pass the sum of the tallest entries it could hold.
      height = [...heights].sort((a, b) => b - a).slice(0, rows).reduce((a, b) => a + b, 0);
      split.push({ lines: lines.slice(0, pick), heights: heights.slice(0, pick) });
    } else {
      // Balanced by count, longer columns first, as the word bank's are.
      let start = 0;
      for (let c = 0; c < columns; c++) {
        const length = Math.floor(pick / columns) + (c < pick % columns ? 1 : 0);
        split.push({ lines: lines.slice(start, start + length), heights: heights.slice(start, start + length) });
        start += length;
      }
      height = Math.max(...split.map((col) => col.heights.reduce((a, b) => a + b, 0)));
    }
    if (!best || height < best.height - 0.001) best = { columns, columnWidth, indent, height, split };
  }
  return best!;
}

export function clueBlock(list: ClueList, { font, size, box, compact }: { font: PdfFontId; size: number; box: { x: number; width: number }; compact: boolean }): ClueBlock {
  const metrics = fontMetrics(font);
  const pick = Math.min(list.pick ?? list.entries.length, list.entries.length);
  const entries = list.entries.map(({ word, clue }) => ({ word: printable(metrics, word), clue: printable(metrics, clue) }));
  const puzzle = layPage(metrics, entries.map((e) => e.clue), pick, size, box.width);
  const answer = layPage(metrics, entries.map((e) => (e.clue ? `${e.word}: ${e.clue}` : e.word)), pick, size, box.width);
  const gap = size * (compact ? GAP.tight : GAP.page);
  const height = gap + Math.max(puzzle.height, answer.height);
  const leading = size * Math.max(LEADING, metrics.ascent - metrics.descent);

  const put = (page: Laid, top: number): MessageLine[] => {
    const out: MessageLine[] = [];
    // One column of short clues is centred under the grid; several fill the width.
    let left = box.x;
    if (page.columns === 1) {
      const widest = Math.max(0, ...page.split.flatMap((c) => c.lines.flat()).map((t) => measureText(metrics, t, size)));
      left += Math.max(0, (box.width - page.indent - widest) / 2);
    }
    let number = 1;
    page.split.forEach((column, c) => {
      const x = left + c * (page.columnWidth + size * COLUMN_GAP);
      let y = top - gap;
      for (const lines of column.lines) {
        const label = `${number++}.`;
        out.push({ text: label, x: x + page.indent - measureText(metrics, `${label} `, size), baseline: y - metrics.ascent * size, font, size });
        for (const text of lines) {
          if (text) out.push({ text, x: x + page.indent, baseline: y - metrics.ascent * size, font, size });
          y -= leading;
        }
        y -= size * BETWEEN;
      }
    });
    return out;
  };

  return { height, place: (top) => ({ puzzle: put(puzzle, top), answer: put(answer, top) }) };
}
