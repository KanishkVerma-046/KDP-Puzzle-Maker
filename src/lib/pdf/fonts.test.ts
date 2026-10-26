import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import * as fontkit from '@pdf-lib/fontkit';
import { describe, expect, it } from 'vitest';
import { getTrim } from '@lib/kdp';
import { addPage, createDocument, PDF_CHARSET, type PdfFontId } from '@lib/pdf';
import { PDF_FONTS } from './fonts';
import { glyphShape, inspectPdf, loadFontBytes } from './__tests__/harness';

const FONT_IDS = Object.keys(PDF_FONTS) as PdfFontId[];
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
      const want = glyphShape(original, original.glyphForCodePoint(ch.codePointAt(0)!).id);
      expect(glyphShape(subset, cid!), `"${ch}" changed in the subset`).toEqual(want);
    }
  });
});
