import { INTERIOR } from '@lib/kdp';
import { fontMetrics, PDF_FONT_FEATURES, registerFontMetrics, type FontMetrics, type SellerFontId } from './fonts';
import { LARGE_PRINT_MIN_FONT_PT } from './guards';
import type { HeadingLayout } from './layout';
import type { Box } from './surface';
import { measureText } from './text';

/*
 * A seller's own font (R14), for titles, headings and front matter only. No fontkit here:
 * the PDF worker reads the file (read-font.ts) and hands back plain numbers and outlines,
 * which this turns into the same FontMetrics the built-in fonts have, plus each text's ink
 * extents. The font never changes a layout: its text is set inside the room the built-in
 * font's text has, or stays in the built-in font.
 */

export const SELLER_FONT_MAX_BYTES = 5 * 1024 * 1024;
/** What the file name kept in the spec may be long. */
export const SELLER_FONT_NAME_MAX = 120;

/** The features a seller font is read and embedded with: no ligatures, as the built-ins. */
export const SELLER_FONT_FEATURES = { liga: PDF_FONT_FEATURES.liga };

/** Advance width, ink box (font units, y up) and outline (SVG path data, y up) of one character. */
export interface SellerGlyph {
  advance: number;
  box: readonly [xMin: number, yMin: number, xMax: number, yMax: number];
  d: string;
}

/** A read font: everything layout and the preview need. Plain data (it crosses from the worker). */
export interface SellerFontData {
  id: SellerFontId;
  fileName: string;
  /** The font's own name, for the page. */
  name: string;
  unitsPerEm: number;
  capHeight: number;
  /** By character, for the characters of PDF_CHARSET the font has. */
  glyphs: Readonly<Record<string, SellerGlyph>>;
}

const fonts = new Map<SellerFontId, SellerFontData>();

/** One table of an sfnt (TTF or OTF) file, or null. */
export function fontTable(bytes: Uint8Array, tag: string): Uint8Array | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 0; i < view.getUint16(4); i++) {
    const at = 12 + 16 * i;
    if (String.fromCharCode(...bytes.subarray(at, at + 4)) !== tag) continue;
    const from = view.getUint32(at + 8);
    return bytes.subarray(from, from + view.getUint32(at + 12));
  }
  return null;
}

export const isSellerFont = (id: string): id is SellerFontId => id.startsWith('seller-');

export function sellerFont(id: SellerFontId): SellerFontData {
  const data = fonts.get(id);
  if (!data) throw new Error(`The font ${id} hasn’t been read.`);
  return data;
}

/** Makes `data.id` a font the layout can measure with. The id is a hash of the file, so registering again changes nothing. */
export function registerSellerFont(data: SellerFontData): SellerFontId {
  fonts.set(data.id, data);
  const { unitsPerEm: em, glyphs } = data;
  const glyph = (ch: string) => (Object.hasOwn(glyphs, ch) ? glyphs[ch] : undefined);
  const get = (ch: string) => {
    const found = glyph(ch);
    if (!found) throw new Error(`The font ${data.id} has no glyph for "${ch}".`);
    return found;
  };
  /** Ink box of one line as drawn: advances only (no kerning), in font units from its origin. */
  const inkUnits = (text: string) => {
    let pen = 0;
    let left = 0;
    let right = 0;
    let top = 0;
    let bottom = 0;
    for (const ch of text) {
      const { advance, box } = get(ch);
      left = Math.min(left, pen + box[0]);
      right = Math.max(right, pen + box[2]);
      bottom = Math.min(bottom, box[1]);
      top = Math.max(top, box[3]);
      pen += advance;
    }
    return { left: -left, width: Math.max(right, pen) - left, top, bottom };
  };
  const all = Object.values(glyphs);
  registerFontMetrics({
    id: data.id,
    unitsPerEm: em,
    ascent: Math.max(data.capHeight, ...all.map((g) => g.box[3])) / em,
    descent: Math.min(0, ...all.map((g) => g.box[1])) / em,
    capHeight: data.capHeight / em,
    has: (ch) => glyph(ch) !== undefined,
    /** The width of the line's ink or advances, whichever is wider, so overhanging letters are counted. */
    units: (text) => inkUnits(text).width,
    ink(text) {
      const { left, top, bottom } = inkUnits(text);
      return { left: left / em, top: top / em, bottom: bottom / em };
    },
  });
  return data.id;
}

/** How far above the baseline `text` reaches, as a multiple of the size (built-in fonts: their ascent). */
export const ascentOf = (font: FontMetrics, text: string): number => (font.ink ? Math.max(font.ink(text).top, font.capHeight) : font.ascent);
/** How far below it, negative. */
export const descentOf = (font: FontMetrics, text: string): number => (font.ink ? font.ink(text).bottom : font.descent);
/** How far left of its origin the line's ink starts, in points (0 for the built-in fonts). */
export const inkLeft = (font: FontMetrics, text: string, size: number): number => (font.ink ? font.ink(text).left * size : 0);

/** The characters of `text` the font has no glyph for, each once. */
export function missingChars(id: SellerFontId, text: string): string[] {
  const { glyphs } = sellerFont(id);
  return [...new Set([...text])].filter((ch) => ch !== '\n' && ch !== '\r' && !Object.hasOwn(glyphs, ch));
}

/** A shrunk heading may be this share of the built-in heading's size, never less. */
const MIN_SHARE = 0.7;

/**
 * A heading in the seller's font, inside the line the built-in font's heading takes and
 * centred where it is, so nothing around it moves. Null when the font lacks a character or
 * would have to shrink too far: the heading then stays as it is.
 */
export function sellerHeading(id: SellerFontId, heading: HeadingLayout, box: Box, largePrint: boolean): HeadingLayout | null {
  const { text, size } = heading;
  if (missingChars(id, text).length > 0) return null;
  const site = fontMetrics(heading.font);
  const font = fontMetrics(id);
  const centre = heading.x + measureText(site, text, size) / 2;
  const width = 2 * Math.min(centre - box.x, box.x + box.width - centre);
  const top = heading.baseline + site.ascent * size;
  const bottom = heading.baseline + site.descent * size;
  const ink = font.ink!(text);
  const best = Math.min(size, width / measureText(font, text, 1), (top - bottom) / (ink.top - ink.bottom));
  const fitted = best >= size ? size : Math.floor(best * 100) / 100;
  if (!(fitted >= Math.min(size, Math.max(size * MIN_SHARE, largePrint ? LARGE_PRINT_MIN_FONT_PT : INTERIOR.minFontSizePt)))) return null;
  const baseline = Math.min(Math.max(heading.baseline, bottom - ink.bottom * fitted), top - ink.top * fitted);
  return { text, font: id, size: fitted, x: centre - measureText(font, text, fitted) / 2 + inkLeft(font, text, fitted), baseline };
}
