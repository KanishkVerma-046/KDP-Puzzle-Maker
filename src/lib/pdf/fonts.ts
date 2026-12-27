import type { PDFFont } from 'pdf-lib';
import { FONT_METRICS_DATA, METRIC_CHARS, type FontMetricsData } from './font-metrics';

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

export type BuiltInFontId = keyof typeof PDF_FONTS;
/** A seller's own font (R14), named by a hash of its file; see seller-font.ts. */
export type SellerFontId = `seller-${string}`;
export type PdfFontId = BuiltInFontId | SellerFontId;

/** Font files by id; pass only the fonts the document uses (each one passed is embedded). */
export type FontBytes = Partial<Record<PdfFontId, Uint8Array | ArrayBuffer>>;

/**
 * Every character PDF text may use, tested to survive subsetting in every font: letters,
 * digits, Latin-1 accented letters (word bank display forms like "Café"), punctuation,
 * curly quotes, dashes, × and © (the copyright page).
 */
export const PDF_CHARSET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 ' +
  '.,:;!?\'"()[]-/&#%+=*@' +
  '‘’“”–—…·×©' +
  'ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÕÖØÙÚÛÜÝßàáâãäåæçèéêëìíîïñòóôõöøùúûüýÿ';

/**
 * OpenType features applied when text is laid out and embedded: tabular figures, so every
 * digit has one width (sudoku digits and puzzle numbers line up), and no ligatures, so
 * text measures character by character ("ffl" in Geist would otherwise become one glyph).
 * Kerning never applies: pdf-lib draws glyph advances only.
 */
export const PDF_FONT_FEATURES = { tnum: true, liga: false };

/**
 * A font's metrics as fractions of the font size, from the generated table: layout and
 * the fit checks measure text with these, without the font files.
 */
export interface FontMetrics {
  readonly id: PdfFontId;
  /** Top of the tallest glyphs above the baseline (hhea ascent), e.g. 0.93 → 0.93 × size. */
  readonly ascent: number;
  /** Bottom of the deepest glyphs, negative (hhea descent). */
  readonly descent: number;
  /** Height of capital letters. */
  readonly capHeight: number;
  /** Whether the font has a glyph for this character (only METRIC_CHARS are known). */
  has(char: string): boolean;
  /** Sum of the characters' advance widths in font units (throws on an unknown character). */
  units(text: string): number;
  readonly unitsPerEm: number;
  /** Seller fonts only: the line's ink, as multiples of the size (`left`: how far it starts before its origin). */
  ink?(text: string): { left: number; top: number; bottom: number };
}

const metricsCache = new Map<PdfFontId, FontMetrics>();
const charIndex = new Map([...METRIC_CHARS].map((ch, i) => [ch, i]));

/** Adds a read seller font, so layout can measure with it (registerSellerFont). */
export function registerFontMetrics(metrics: FontMetrics): void {
  metricsCache.set(metrics.id, metrics);
}

/** Metrics of a PDF font, no font file needed. */
export function fontMetrics(id: PdfFontId): FontMetrics {
  let metrics = metricsCache.get(id);
  if (metrics) return metrics;
  if (!(id in FONT_METRICS_DATA)) throw new Error(`The font ${id} hasn’t been read.`);
  const data: FontMetricsData = FONT_METRICS_DATA[id as BuiltInFontId];
  const em = data.unitsPerEm;
  const width = (ch: string) => {
    const i = charIndex.get(ch);
    return i === undefined ? 0 : data.widths[i]!;
  };
  metrics = {
    id,
    ascent: data.ascent / em,
    descent: data.descent / em,
    capHeight: data.capHeight / em,
    unitsPerEm: em,
    has: (ch) => width(ch) > 0,
    units(text) {
      let total = 0;
      for (const ch of text) {
        const w = width(ch);
        if (w === 0) throw new Error(`The font ${id} has no glyph for "${ch}".`);
        total += w;
      }
      return total;
    },
  };
  metricsCache.set(id, metrics);
  return metrics;
}

/** An embedded font: its metrics plus the pdf-lib font that draws it. */
export interface PdfFont extends FontMetrics {
  readonly pdfFont: PDFFont;
}

