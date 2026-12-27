import { normalizeMessage, type NormalizedMessage } from '@lib/puzzles/wordsearch/message';
import { fontMetrics, type FontMetrics, type PdfFontId } from './fonts';
import { measureText, wrapText } from './text';

/*
 * The text under a word search with a hidden message: on the puzzle page how to read it and a
 * blank per letter, on the answer page the message. Both are measured, and the taller height
 * is kept on both pages, so the answer page mirrors the puzzle page.
 */

export const MESSAGE_PUZZLE_TEXT = 'Hidden message: read the leftover letters from left to right, top to bottom.';
/** Several puzzles to a page: a shorter line, so the block fits a quarter page. */
export const MESSAGE_SHORT_TEXT = 'Hidden message (leftover letters):';
export const MESSAGE_ANSWER_LABEL = 'Hidden message:';

export interface MessageStyle {
  /** The line that says how to read it, and the message on the answer page. */
  size: number;
  /** The blanks. */
  blank: number;
}

export interface MessageLine {
  text: string;
  x: number;
  baseline: number;
  font: PdfFontId;
  size: number;
}

interface Row {
  text: string;
  size: number;
}

/** Room above the block, and each line, as shares of the text size; tighter under a thumbnail or on a shared page. */
const PAGE = { gap: 1.2, leading: 1.45 };
const TIGHT = { gap: 0.5, leading: 1.25 };

/** Greedy lines of whole words; a word wider than the line is cut into pieces that fit. */
export function wrap(font: FontMetrics, words: readonly string[], size: number, width: number, gap: string): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line}${gap}${word}` : word;
    if (measureText(font, candidate, size) <= width) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    for (const ch of word) {
      if (line && measureText(font, line + ch, size) > width) {
        lines.push(line.trimEnd());
        line = '';
      }
      line += ch;
    }
  }
  if (line) lines.push(line);
  return lines;
}

const rows = (lines: readonly string[], size: number): Row[] => lines.map((text) => ({ text, size }));

export interface MessageBlock {
  /** Points the block takes under the grid and word bank, gap included. */
  height: number;
  /** Lines of each page, placed with the block's top at `top`, centred in the box. */
  place(top: number, x: number, width: number): { puzzle: MessageLine[]; answer: MessageLine[] };
}

/** Null without a message (or with one the grid can't take, which the word list checks report). */
export function messageBlock(
  message: string | undefined,
  { font, style, width, answerOnly, compact = false }: { font: PdfFontId; style: MessageStyle; width: number; answerOnly: boolean; compact?: boolean },
): MessageBlock | null {
  if (!message) return null;
  let parsed: NormalizedMessage;
  try {
    parsed = normalizeMessage(message);
  } catch {
    return null;
  }
  const metrics = fontMetrics(font);
  if (![...parsed.display, '_'].every((ch) => ch === ' ' || metrics.has(ch))) return null;
  const { size, blank } = style;
  const answer = rows(wrap(metrics, `${MESSAGE_ANSWER_LABEL} ${parsed.display}`.split(' '), size, width, ' '), size);
  let puzzle: Row[] = [];
  if (!answerOnly) {
    const lead = compact ? MESSAGE_SHORT_TEXT : MESSAGE_PUZZLE_TEXT;
    const intro = wrapText(metrics, lead, { size, width });
    const blanks = parsed.blanks.map((word) => [...word].join(' '));
    puzzle = [...rows(intro.ok ? intro.lines : wrap(metrics, lead.split(' '), size, width, ' '), size), ...rows(wrap(metrics, blanks, blank, width, '   '), blank)];
  }
  const spacing = answerOnly || compact ? TIGHT : PAGE;
  const heightOf = (lines: readonly Row[]) => lines.reduce((sum, line) => sum + line.size * spacing.leading, 0);
  const gap = size * spacing.gap;
  return {
    height: gap + Math.max(heightOf(puzzle), heightOf(answer)),
    place(top, x, boxWidth) {
      const put = (lines: readonly Row[]): MessageLine[] => {
        let y = top - gap;
        return lines.map(({ text, size: s }) => {
          const line = { text, x: x + (boxWidth - measureText(metrics, text, s)) / 2, baseline: y - metrics.ascent * s, font, size: s };
          y -= s * spacing.leading;
          return line;
        });
      };
      return { puzzle: put(puzzle), answer: put(answer) };
    },
  };
}
