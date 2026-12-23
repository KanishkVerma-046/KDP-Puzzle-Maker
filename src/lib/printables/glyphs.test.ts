import { describe, expect, it } from 'vitest';
import { fontkit } from '@lib/pdf/fontkit';
import { PDF_FONT_FEATURES, PDF_FONTS } from '@lib/pdf/fonts';
import { readFileSync } from 'node:fs';
import { ttfGlyphs } from './build';

// The PDF places text by glyph widths alone (no kerning), so the preview and pin must too.
describe('ttfGlyphs', () => {
  it('advances each glyph by its own width, not the kerned advance', () => {
    const font = fontkit.create(readFileSync(`src/assets/fonts-pdf/${PDF_FONTS['geist-semibold'].file}`));
    const text = 'AVATAR To. Yo, LT';
    const run = font.layout(text, PDF_FONT_FEATURES as unknown as string[]);
    // The sample does kern in this font: otherwise the test would prove nothing.
    expect(run.glyphs.some((g, i) => run.positions[i]!.xAdvance !== g.advanceWidth)).toBe(true);
    expect(ttfGlyphs.layout('geist-semibold', text).glyphs.map((g) => g.advance)).toEqual(run.glyphs.map((g) => g.advanceWidth));
  });
});
