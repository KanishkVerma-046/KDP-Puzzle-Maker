import { withUnit } from '@lib/kdp';
import { createDocument, addPageOfSize } from './document';
import { fontkit } from './fontkit';
import { PDF_CHARSET, type SellerFontId } from './fonts';
import { registerSellerFont, SELLER_FONT_FEATURES, SELLER_FONT_MAX_BYTES, type SellerFontData, type SellerGlyph } from './seller-font';

/*
 * Reads a seller's font file (R14), in the PDF worker: what it is, whether its licence
 * bits and format allow embedding it, and the numbers and outlines of the characters the
 * book can print. Every refusal is a plain message for the page. A last check makes a
 * small PDF with it, so a font the PDF writer can't embed is refused now, not at export.
 */

export class SellerFontError extends Error {
  override name = 'SellerFontError';
}

/** Outline data past this is refused: it would slow every preview page down. */
const MAX_PATH_CHARS = 2_000_000;

const COLOUR_TABLES = ['COLR', 'sbix', 'CBDT', 'CBLC', 'SVG'];

interface FontkitFont {
  unitsPerEm: number;
  capHeight?: number;
  ascent: number;
  fullName?: string | null;
  familyName?: string | null;
  directory: { tables: Record<string, unknown> };
  'OS/2'?: { fsType?: Record<string, boolean> };
  cmap?: { tables?: { platformID: number; encodingID: number }[] };
  'CFF '?: { isCIDFont?: boolean };
  glyphForCodePoint(codePoint: number): { id: number };
  hasGlyphForCodePoint(codePoint: number): boolean;
  layout(text: string, features: object): { glyphs: { id: number; advanceWidth: number; bbox: { minX: number; minY: number; maxX: number; maxY: number }; path: { toSVG(): string } }[] };
}

/** FNV-1a, to tell one font file from another. */
function hash(bytes: Uint8Array): number {
  let h = 0x811c9dc5;
  for (const byte of bytes) h = Math.imul(h ^ byte, 0x01000193) >>> 0;
  return h;
}

/** The file's kind by its first four bytes. */
function checkKind(bytes: Uint8Array): void {
  const tag = String.fromCharCode(...bytes.subarray(0, 4));
  if (tag === 'OTTO' || tag === 'true' || tag === '\0\x01\0\0') return;
  if (tag === 'ttcf') throw new SellerFontError('This is a font collection (several fonts in one file), which isn’t supported. Choose a single TTF or OTF file.');
  if (tag === 'wOFF' || tag === 'wOF2') throw new SellerFontError('WOFF web fonts aren’t supported. Choose the TTF or OTF version of the font.');
  throw new SellerFontError('This isn’t a TTF or OTF font file.');
}

function read(bytes: Uint8Array, fileName: string): SellerFontData {
  const font = fontkit.create(bytes) as unknown as FontkitFont;
  const tables = new Set(Object.keys(font.directory.tables).map((tag) => tag.trim()));
  if (tables.has('fvar') || tables.has('CFF2')) {
    throw new SellerFontError('This is a variable font, which isn’t supported. Choose a single-style (static) TTF or OTF file, for example the Bold one.');
  }
  if (COLOUR_TABLES.some((tag) => tables.has(tag))) throw new SellerFontError('This is a colour font, and KDP interiors are black and white. Choose a plain TTF or OTF font.');
  if (!tables.has('glyf') && !tables.has('CFF')) throw new SellerFontError('This font has no letter outlines to print.');
  const maps = font.cmap?.tables ?? [];
  const unicode = maps.some((m) => m.platformID === 0 || (m.platformID === 3 && (m.encodingID === 1 || m.encodingID === 10)));
  if (!unicode && maps.some((m) => m.platformID === 3 && m.encodingID === 0)) {
    throw new SellerFontError('This is a symbol font: its letters are pictures, so it can’t set titles. Choose a text font.');
  }
  // A CID-keyed font numbers its glyphs its own way, which the PDF writer doesn't follow.
  if (font['CFF ']?.isCIDFont) throw new SellerFontError('This OTF is a CID-keyed font, which isn’t supported. Choose a TTF version or another font.');
  const licence = font['OS/2']?.fsType ?? {};
  if ((licence.noEmbedding && !licence.viewOnly && !licence.editable) || licence.bitmapOnly) {
    throw new SellerFontError('This font’s own settings don’t allow it to be embedded in a document (restricted licence). Choose another font.');
  }
  const em = font.unitsPerEm;
  if (!Number.isInteger(em) || em < 16 || em > 16_384) throw new SellerFontError('This font file is damaged.');
  const fits = (n: number) => Number.isFinite(n) && Math.abs(n) <= 4 * em;

  const glyphs: Record<string, SellerGlyph> = {};
  let length = 0;
  for (const ch of PDF_CHARSET) {
    if (!font.hasGlyphForCodePoint(ch.codePointAt(0)!)) continue;
    const run = font.layout(ch, SELLER_FONT_FEATURES).glyphs;
    // The glyph the character map names: the only ones whose widths the PDF lists.
    const glyph = run.length === 1 && run[0]!.id === font.glyphForCodePoint(ch.codePointAt(0)!).id ? run[0]! : null;
    if (!glyph || glyph.id === 0 || !fits(glyph.advanceWidth) || glyph.advanceWidth <= 0) continue;
    const space = ch === ' ';
    const d = space ? '' : glyph.path.toSVG();
    const { minX, minY, maxX, maxY } = glyph.bbox;
    // A glyph that would draw nothing (no outline, or one without area) is treated as missing.
    if (!space && (!d || !(maxX > minX && maxY > minY))) continue;
    const box = space ? ([0, 0, 0, 0] as const) : ([minX, minY, maxX, maxY] as const);
    if (!box.every(fits)) throw new SellerFontError('This font file is damaged.');
    length += d.length;
    if (length > MAX_PATH_CHARS) throw new SellerFontError('This font’s letters are too detailed to use. Choose a simpler font.');
    glyphs[ch] = { advance: glyph.advanceWidth, box: [...box], d };
  }
  const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].filter((ch) => glyphs[ch] || glyphs[ch.toLowerCase()]).length;
  if (!glyphs[' '] || letters < 26) throw new SellerFontError('This font doesn’t have the Latin letters A to Z and a space, so it can’t set your titles.');

  const id: SellerFontId = `seller-${hash(bytes).toString(16).padStart(8, '0')}`;
  return {
    id,
    fileName,
    name: (font.fullName || font.familyName || fileName).slice(0, 80),
    unitsPerEm: em,
    capHeight: fits(font.capHeight ?? NaN) && font.capHeight! > 0 ? font.capHeight! : Math.round(0.7 * em),
    glyphs,
  };
}

/** The font's data, registered for layout; throws SellerFontError with a message for the page. */
export async function readSellerFont(bytes: Uint8Array, fileName: string): Promise<SellerFontData> {
  if (bytes.length > SELLER_FONT_MAX_BYTES) throw new SellerFontError(`Font files up to ${withUnit(SELLER_FONT_MAX_BYTES / 1024 / 1024, 'MB')} can be used; this one is larger.`);
  checkKind(bytes);
  try {
    const data = read(bytes, fileName);
    registerSellerFont(data);
    const doc = await createDocument({ title: 'check', author: '', creationDate: new Date(0), fonts: { [data.id]: bytes } });
    const page = addPageOfSize(doc, { width: 4000, height: 100 });
    page.text(Object.keys(data.glyphs).join(''), { x: 10, y: 40, font: data.id, size: 8 });
    await doc.save();
    return data;
  } catch (error) {
    if (error instanceof SellerFontError) throw error;
    console.warn('[font] couldn’t be read', error);
    throw new SellerFontError('This font file is damaged or of a kind that can’t be embedded. Try another TTF or OTF file.');
  }
}
