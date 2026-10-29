import { INTERIOR, withUnit } from '@lib/kdp';
import type { FontMetrics } from './fonts';

/** A result that is either the value or a message saying why it can't be had. */
export type TextResult<T> = ({ ok: true } & T) | { ok: false; error: string };

/** Advance width of one line of text, in points; exactly what pdf-lib draws (no kerning). */
export function measureText(font: FontMetrics, text: string, size: number): number {
  return text ? font.units(text) * (size / font.unitsPerEm) : 0;
}

/** Sizes are rounded down to this step, so a fitted size always fits. */
const SIZE_STEP = 0.01;

/**
 * The largest size up to `size` at which one line of text fits `width` (and `height`, as
 * ascent to descent), never under `minSize` or KDP's 7 pt. Returns an error rather than
 * a size that overflows.
 */
export function fitTextInBox(
  font: FontMetrics,
  text: string,
  { width, height = Infinity, size, minSize = INTERIOR.minFontSizePt }: { width: number; height?: number; size: number; minSize?: number },
): TextResult<{ size: number }> {
  const floor = Math.max(minSize, INTERIOR.minFontSizePt);
  const atOne = measureText(font, text, 1);
  const byWidth = atOne > 0 ? width / atOne : Infinity;
  const byHeight = height / (font.ascent - font.descent);
  const best = Math.min(size, Math.floor(Math.min(byWidth, byHeight) / SIZE_STEP) * SIZE_STEP);
  const fitted = best >= size ? size : best;
  if (fitted < floor) {
    return { ok: false, error: `"${text}" doesn't fit at ${withUnit(floor, 'pt')}, the smallest size allowed here.` };
  }
  return { ok: true, size: fitted };
}

/**
 * Breaks a short paragraph into lines no wider than `width` at `size`, greedily at
 * spaces. A single word wider than the line is an error (no hyphenation).
 */
export function wrapText(
  font: FontMetrics,
  text: string,
  { size, width }: { size: number; width: number },
): TextResult<{ lines: string[] }> {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    if (measureText(font, word, size) > width) {
      return { ok: false, error: `"${word}" is wider than the line at ${withUnit(size, 'pt')}.` };
    }
    const candidate = line ? `${line} ${word}` : word;
    if (measureText(font, candidate, size) <= width) {
      line = candidate;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return { ok: true, lines };
}
