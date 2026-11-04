import type { PdfFontId } from '@lib/pdf/fit';
import type { WordSearchPage } from '@lib/tools/wordsearch-page';

/*
 * A printable's preview as a standalone SVG file: the makers' page model (wordSearchPage,
 * the PDF's own layout) with every letter drawn from the PDF font's glyph outline. An SVG
 * shown with <img> can't load the page's web fonts, so text can't stay text; each glyph is
 * one <path> in <defs>, placed with <use>, which keeps the file small (a 15 × 15 page is
 * about 20 KB). The glyphs come from a GlyphSource (build.ts reads the TTFs with fontkit),
 * laid out with the PDF's features, so positions match the PDF to the point.
 */

export interface GlyphRun {
  /** Glyph ids in order and their advance widths, in font units. */
  glyphs: { id: number; advance: number }[];
  unitsPerEm: number;
}

export interface GlyphSource {
  /** The text laid out as the PDF lays it out (PDF_FONT_FEATURES, no kerning). */
  layout(font: PdfFontId, text: string): GlyphRun;
  /** The glyph's outline as SVG path data in font units (y up); '' for a blank glyph. */
  outline(font: PdfFontId, glyphId: number): string;
}

const round = (n: number) => Math.round(n * 100) / 100;

const escapeXml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The page as an SVG document, white paper, ink in black. `title` names the image for assistive tech. */
export function pageSvg(page: WordSearchPage, glyphs: GlyphSource, { title }: { title: string }): string {
  const defs = new Map<string, { ref: string; d: string }>();
  const uses: string[] = [];
  for (const t of page.texts) {
    const run = glyphs.layout(t.font, t.text);
    const scale = t.size / run.unitsPerEm;
    const width = run.glyphs.reduce((sum, g) => sum + g.advance, 0) * scale;
    let x = t.anchor === 'middle' ? t.x - width / 2 : t.x;
    for (const g of run.glyphs) {
      const key = `${t.font}:${g.id}`;
      let def = defs.get(key);
      if (!def) {
        def = { ref: `g${defs.size}`, d: glyphs.outline(t.font, g.id) };
        defs.set(key, def);
      }
      if (def.d) uses.push(`<use href="#${def.ref}" transform="translate(${round(x)} ${round(t.y)}) scale(${round(scale * 1e4) / 1e4} ${-round(scale * 1e4) / 1e4})"/>`);
      x += g.advance * scale;
    }
  }
  const { frame } = page;
  const marks = page.marks.map((m) =>
    m.shape === 'line'
      ? `<line x1="${m.x1}" y1="${m.y1}" x2="${m.x2}" y2="${m.y2}" stroke-width="${m.width}" stroke-linecap="round"/>`
      : `<path d="${m.d}" stroke-width="${m.width}" fill="none"/>`,
  );
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${page.width} ${page.height}" width="${page.width}" height="${page.height}">`,
    `<title>${escapeXml(title)}</title>`,
    `<defs>${[...defs.values()].filter((d) => d.d).map((d) => `<path id="${d.ref}" d="${d.d}"/>`).join('')}</defs>`,
    `<rect width="${page.width}" height="${page.height}" fill="#ffffff"/>`,
    marks.length > 0 ? `<g stroke="#666666">${marks.join('')}</g>` : '',
    `<rect x="${frame.x}" y="${frame.y}" width="${frame.width}" height="${frame.height}" fill="none" stroke="#000000" stroke-width="${frame.strokeWidth}"/>`,
    `<g fill="#000000">${uses.join('')}</g>`,
    '</svg>',
  ].join('');
}
