import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import * as fontkit from '@pdf-lib/fontkit';
import { describe, expect, it } from 'vitest';
import { getTrim } from '@lib/kdp';
import { addPage, createDocument, fontMetrics, measureText, PDF_CHARSET, PDF_FONT_FEATURES, type BuiltInFontId } from '@lib/pdf';
import { PDF_FONTS } from './fonts';
import { unwrapFontkit } from './fontkit';
import { METRIC_CHARS } from './font-metrics';
import { WORD_POOL } from './__tests__/wordsearch-fixtures';
import { glyphShape, inspectPdf, loadFontBytes } from './__tests__/harness';

const FONT_IDS = Object.keys(PDF_FONTS) as BuiltInFontId[];
const FIXED_DATE = new Date('2026-01-01T00:00:00Z');

describe('PDF fonts', () => {
  it.each(FONT_IDS)('%s is a static TTF with its OFL licence beside it', (id) => {
    const file = join(process.cwd(), 'src/assets/fonts-pdf', PDF_FONTS[id].file);
    expect(existsSync(file)).toBe(true);
    expect(existsSync(join(dirname(file), 'OFL.txt'))).toBe(true);
    const font = fontkit.create(loadFontBytes([id])[id]!);
    // fontkit's typings leave out variationAxes; a static font has none.
    const { variationAxes } = font as unknown as { variationAxes: Record<string, unknown> };
    expect(variationAxes, 'variable fonts are not supported').toEqual({});
  });

  it.each(FONT_IDS)('%s has a glyph for every character in PDF_CHARSET', (id) => {
    const font = fontkit.create(loadFontBytes([id])[id]!);
    const missing = [...PDF_CHARSET].filter((ch) => ch !== ' ' && !font.hasGlyphForCodePoint(ch.codePointAt(0)!));
    expect(missing).toEqual([]);
  });

  it.each(FONT_IDS)('%s keeps every PDF_CHARSET glyph intact when subset', async (id) => {
    const bytes = loadFontBytes([id]);
    const doc = await createDocument({ title: 'Glyphs', author: 'Test', creationDate: FIXED_DATE, fonts: bytes });
    const page = addPage(doc, { trim: getTrim('8.5x11'), bleed: false });
    // One text item per character, so no ligature or contextual alternate changes the glyph.
    [...PDF_CHARSET].forEach((ch, i) => {
      if (ch !== ' ') page.text(ch, { x: 36 + (i % 20) * 24, y: 700 - Math.floor(i / 20) * 24, font: id, size: 12 });
    });
    const pdf = await inspectPdf(await doc.save());

    expect(pdf.fonts).toHaveLength(1);
    const [embedded] = pdf.fonts;
    expect(embedded!.subset).toBe(true);
    expect(embedded!.fontFile).not.toBeNull();

    const original = fontkit.create(bytes[id]!);
    const subset = fontkit.create(embedded!.fontFile!);
    const cidFor = new Map([...embedded!.toUnicode].map(([cid, text]) => [text, cid]));
    for (const ch of PDF_CHARSET) {
      if (ch === ' ') continue;
      const cid = cidFor.get(ch);
      expect(cid, `"${ch}" is missing from the ToUnicode map`).toBeDefined();
      // The glyph the layout features pick (tabular figures for digits).
      const want = glyphShape(original, original.layout(ch, PDF_FONT_FEATURES).glyphs[0]!.id);
      expect(glyphShape(subset, cid!), `"${ch}" changed in the subset`).toEqual(want);
    }
  });

  it.each(FONT_IDS)('%s metrics table matches the TTF (regenerate: node scripts/gen-font-metrics.mjs)', (id) => {
    const font = fontkit.create(loadFontBytes([id])[id]!);
    const em = font.unitsPerEm;
    const m = fontMetrics(id);
    expect([m.ascent, m.descent, m.capHeight]).toEqual([font.ascent / em, font.descent / em, font.capHeight / em]);
    for (const ch of METRIC_CHARS) {
      const has = font.hasGlyphForCodePoint(ch.codePointAt(0)!);
      expect(m.has(ch), `has "${ch}"`).toBe(has);
      if (has) expect(measureText(m, ch, em), `width of "${ch}"`).toBe(font.layout(ch, PDF_FONT_FEATURES).glyphs[0]!.advanceWidth);
    }
    for (const ch of PDF_CHARSET) expect(METRIC_CHARS, `"${ch}" in the table`).toContain(ch);
  });

  it.each(FONT_IDS)('%s: measureText equals what pdf-lib draws, for whole strings', async (id) => {
    const doc = await createDocument({ title: 'T', author: 'A', creationDate: FIXED_DATE, fonts: loadFontBytes([id]) });
    const samples = [...WORD_POOL, 'office waffle fluffy', 'Puzzle 1234567890: Solution', 'AV To Wa', PDF_CHARSET];
    for (const text of samples) {
      expect(measureText(fontMetrics(id), text, 11.5), text).toBe(doc.font(id).pdfFont.widthOfTextAtSize(text, 11.5));
    }
  });

  it('finds fontkit in its ESM build too, which exports it only as default (what browsers and workers get)', async () => {
    const file = '@pdf-lib/fontkit/dist/fontkit.es.js'; // untyped, so not a literal import
    const esm: unknown = await import(/* @vite-ignore */ file);
    expect((esm as { create?: unknown }).create).toBeUndefined();
    expect(typeof unwrapFontkit(esm).create).toBe('function');
    expect(typeof unwrapFontkit(fontkit).create).toBe('function');
  });

  it('uses tabular figures and no ligatures, so every digit has one width and text measures per character', () => {
    expect(PDF_FONT_FEATURES).toMatchObject({ tnum: true, liga: false });
    for (const id of FONT_IDS) {
      const widths = new Set([...'0123456789'].map((d) => measureText(fontMetrics(id), d, 10)));
      expect(widths.size, id).toBe(1);
    }
  });
});
