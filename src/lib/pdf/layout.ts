import { withUnit } from '@lib/kdp';
import { fontMetrics, type PdfFontId } from './fonts';
import type { Box } from './page';
import { fitTextInBox, measureText } from './text';

/*
 * Pieces every puzzle renderer shares: the heading line and the "doesn't fit" answer.
 * Layout measures with the generated font metrics (no font files), so the fit checks the
 * UI runs before generating and the renderers that draw later compute the same thing.
 */

/** A puzzle page or its solution. */
export type PuzzleMode = 'puzzle' | 'answer';

export interface DoesntFit {
  ok: false;
  code: 'doesnt-fit';
  error: string;
}

export const doesntFit = (error: string): DoesntFit => ({ ok: false, code: 'doesnt-fit', error });

/** Thrown by whole-document exports when a puzzle doesn't fit; the message says what to change. */
export class PdfFitError extends Error {
  override name = 'PdfFitError';
  readonly code = 'doesnt-fit';
}

/** Rounds down to one decimal, for sizes in messages (never overstates what fits). */
export const oneDecimal = (n: number): number => Math.floor(Math.max(0, n) * 10) / 10;

/**
 * "Puzzle 12: Animals", "Solution 12: Animals", "Animals: solution", with an optional
 * label after a middle dot ("Puzzle 4 · Hard"); null when there's nothing to say.
 */
export function puzzleHeading({
  puzzleNumber,
  title,
  mode = 'puzzle',
  label,
}: {
  puzzleNumber?: number;
  title?: string;
  mode?: PuzzleMode;
  label?: string;
}): string | null {
  const answer = mode === 'answer';
  const name = puzzleNumber === undefined ? null : `${answer ? 'Solution' : 'Puzzle'} ${puzzleNumber}`;
  let text: string | null;
  if (name && title) text = `${name}: ${title}`;
  else if (name) text = name;
  else if (title) text = answer ? `${title}: solution` : title;
  else text = answer ? 'Solution' : null;
  if (label) return text ? `${text} · ${label}` : label;
  return text;
}

export interface HeadingStyle {
  font: PdfFontId;
  /** Preferred size; the space below the heading is 0.75 × this. */
  size: number;
  /** It may shrink to this to fit the width, never further. */
  minSize: number;
}

export interface HeadingLayout {
  text: string;
  font: PdfFontId;
  size: number;
  x: number;
  baseline: number;
}

/**
 * A centred heading at the top of `box`, and the top of the space left below it. No text
 * gives no heading and the whole box.
 */
export function layoutHeading(
  text: string | null,
  box: Box,
  style: HeadingStyle,
): { ok: true; heading: HeadingLayout | null; top: number } | DoesntFit {
  const top = box.y + box.height;
  if (!text) return { ok: true, heading: null, top };
  const font = fontMetrics(style.font);
  const fit = fitTextInBox(font, text, { width: box.width, size: style.size, minSize: style.minSize });
  if (!fit.ok) return doesntFit(`The heading “${text}” is too long for this page, even at ${withUnit(style.minSize, 'pt')}.`);
  const baseline = top - font.ascent * fit.size;
  return {
    ok: true,
    heading: { text, font: style.font, size: fit.size, x: box.x + (box.width - measureText(font, text, fit.size)) / 2, baseline },
    top: baseline + font.descent * fit.size - style.size * 0.75,
  };
}

/** A heading moved down by `dy` points (null stays null). */
export const lowerHeading = (heading: HeadingLayout | null, dy: number): HeadingLayout | null => heading && { ...heading, baseline: heading.baseline - dy };

/** Baseline that centres a capital letter or digit of `size` vertically on `y`. */
export function centredBaseline(font: PdfFontId, size: number, y: number): number {
  return y - (fontMetrics(font).capHeight * size) / 2;
}
