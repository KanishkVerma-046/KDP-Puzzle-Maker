import * as fontkitModule from '@pdf-lib/fontkit';
import type { PDFFont } from 'pdf-lib';
import { FONT_METRICS_DATA, METRIC_CHARS, type FontMetricsData } from './font-metrics';

type Fontkit = typeof fontkitModule;

/**
 * fontkit's ESM build (what Vite bundles for browsers and workers) exports it only as
 * `default`; its typings and Node's CJS interop give the named exports. Take `default`
 * when it's there, so `create` exists in both (a namespace import broke the worker).
 */
export function unwrapFontkit(module: unknown): Fontkit {
  const { default: inner } = module as { default?: Fontkit };
  return inner && typeof inner.create === 'function' ? inner : (module as Fontkit);
}

const fontkit = unwrapFontkit(fontkitModule);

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
}

const metricsCache = new Map<PdfFontId, FontMetrics>();
const charIndex = new Map([...METRIC_CHARS].map((ch, i) => [ch, i]));

/** Metrics of a PDF font, no font file needed. */
export function fontMetrics(id: PdfFontId): FontMetrics {
  let metrics = metricsCache.get(id);
  if (metrics) return metrics;
  const data: FontMetricsData = FONT_METRICS_DATA[id];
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

export { fontkit };
