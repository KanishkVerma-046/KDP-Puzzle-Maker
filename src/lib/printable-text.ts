import { fontMetrics, type PdfFontId } from '@lib/pdf/fit';

/*
 * Text a seller typed that ends up printed (titles, word bank entries) or quoted back in a
 * message: which characters the PDF fonts can't draw, and how to shorten a long quote.
 * Anything that measures such text throws on a character the font has no glyph for, so
 * it is checked here first.
 */

const FONTS: readonly PdfFontId[] = ['geist-regular', 'geist-medium', 'geist-semibold'];
const LARGE_PRINT_FONTS: readonly PdfFontId[] = ['atkinson-regular', 'atkinson-bold'];
/** How many characters a message names before "and more". */
const NAMED = 5;
export const QUOTE_MAX = 40;
const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' });

/** The characters of `text` (whole emoji, not their parts) the PDF fonts have no glyph for, each once. */
export function unprintable(text: string, largePrint: boolean): string[] {
  const fonts = (largePrint ? LARGE_PRINT_FONTS : FONTS).map(fontMetrics);
  const drawn = (ch: string) => ch === ' ' || fonts.every((font) => font.has(ch));
  // Almost all text prints: only then is it worth splitting into whole characters.
  if ([...text].every(drawn)) return [];
  const bad = new Set<string>();
  for (const { segment } of graphemes.segment(text)) {
    if (![...segment].every(drawn)) bad.add(segment);
  }
  return [...bad];
}

/** "The title has “日”, which the PDF’s fonts can’t print. …", or null when everything prints. */
export function characterProblem(subject: string, text: string, largePrint: boolean, fonts = 'the PDF’s fonts'): string | null {
  const bad = unprintable(text, largePrint);
  if (bad.length === 0) return null;
  const visible = bad.filter((ch) => !/^[\p{Z}\p{C}\p{M}]+$/u.test(ch)).map((ch) => `“${ch}”`);
  let named = 'a character you can’t see';
  if (visible.length > NAMED) named = `${visible.slice(0, NAMED).join(', ')} and more`;
  else if (visible.length > 1) named = `${visible.slice(0, -1).join(', ')} and ${visible.at(-1)}`;
  else if (visible.length === 1) named = visible[0]!;
  return `${subject} has ${named}, which ${fonts} can’t print. Use Latin letters, digits and common punctuation.`;
}

/** The title as it can be measured and drawn: none while it has a character that can't be printed. */
export const printedTitle = (title: string, largePrint: boolean): string => (unprintable(title, largePrint).length > 0 ? '' : title);

/** A typed word as a message quotes it: cut after QUOTE_MAX characters. */
export function shortQuote(word: string): string {
  // Code points, so an emoji is never cut in half; the slice keeps a huge line cheap.
  const chars = [...word.slice(0, QUOTE_MAX * 2 + 2)];
  return chars.length > QUOTE_MAX ? `${chars.slice(0, QUOTE_MAX).join('')}…` : word;
}
