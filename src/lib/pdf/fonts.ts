import * as fontkit from '@pdf-lib/fontkit';
import type { PDFFont } from 'pdf-lib';

/**
 * Fonts the PDF writer embeds: static TTFs in `src/assets/fonts-pdf/` (OFL, licence beside
 * each family; source and version in docs/decisions.md). The module never loads them: the
 * caller passes the bytes, fetched only when a PDF is actually being made.
 *
 * `tag` is the six-letter subset prefix of the embedded name ("GEISTR+Geist-Regular").
 * It's fixed so the same input gives the same bytes (pdf-lib would add a random suffix).
 */
export const PDF_FONTS = {
  'geist-regular': { file: 'geist/Geist-Regular.ttf', tag: 'GEISTR' },
  'geist-medium': { file: 'geist/Geist-Medium.ttf', tag: 'GEISTM' },
  'geist-semibold': { file: 'geist/Geist-SemiBold.ttf', tag: 'GEISTS' },
  'atkinson-regular': { file: 'atkinson-hyperlegible/AtkinsonHyperlegible-Regular.ttf', tag: 'ATKINR' },
  'atkinson-bold': { file: 'atkinson-hyperlegible/AtkinsonHyperlegible-Bold.ttf', tag: 'ATKINB' },
} as const satisfies Record<string, { file: string; tag: string }>;

export type PdfFontId = keyof typeof PDF_FONTS;

/** Font files by id; pass only the fonts the document uses (each one passed is embedded). */
export type FontBytes = Partial<Record<PdfFontId, Uint8Array | ArrayBuffer>>;

/**
 * Every character PDF text may use, tested to survive subsetting in every font: letters,
 * digits, Latin-1 accented letters (word bank display forms like "Café"), punctuation,
 * curly quotes, dashes and ×.
 */
export const PDF_CHARSET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 ' +
  '.,:;!?\'"()[]-/&#%+=*@' +
  '‘’“”–—…·×' +
  'ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÕÖØÙÚÛÜÝßàáâãäåæçèéêëìíîïñòóôõöøùúûüýÿ';

/** An embedded font with the metrics layout needs, as fractions of the font size. */
export interface PdfFont {
  readonly id: PdfFontId;
  readonly pdfFont: PDFFont;
  /** Top of the tallest glyphs above the baseline (hhea ascent), e.g. 0.93 → 0.93 × size. */
  readonly ascent: number;
  /** Bottom of the deepest glyphs, negative (hhea descent). */
  readonly descent: number;
  /** Height of capital letters. */
  readonly capHeight: number;
  /** Whether the font has a glyph for this character. */
  has(char: string): boolean;
}

export function fontMetrics(bytes: Uint8Array): Pick<PdfFont, 'ascent' | 'descent' | 'capHeight' | 'has'> {
  const font = fontkit.create(bytes);
  const em = font.unitsPerEm;
  return {
    ascent: font.ascent / em,
    descent: font.descent / em,
    capHeight: font.capHeight / em,
    has: (char) => font.hasGlyphForCodePoint(char.codePointAt(0)!),
  };
}

export { fontkit };
