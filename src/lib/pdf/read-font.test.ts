import { describe, expect, it } from 'vitest';
import { PDF_CHARSET } from './fonts';
import { atkinson, otf, tableOf, withBlankGlyph, withFsType, withSymbolCmap, withTable } from './__tests__/seller-fonts';
import { inspectPdf } from './__tests__/harness';
import { addPage, createDocument } from './document';
import { readSellerFont } from './read-font';
import { SELLER_FONT_MAX_BYTES } from './seller-font';

const read = (bytes: Uint8Array) => readSellerFont(bytes, 'mine.ttf');
const header = (tag: string) => Uint8Array.from([...tag, ...'\0'.repeat(60)].map((c) => c.charCodeAt(0)));

describe('readSellerFont', () => {
  // Whole, never subsetted: fontkit's subsetter writes CFF fonts no reader can open and
  // drops letters from some TrueType ones (found by rendering real fonts).
  it.each([
    ['TrueType outlines', atkinson(), atkinson()],
    ['CFF outlines', otf(), tableOf(otf(), 'CFF ')],
  ])('reads %s, and the PDF embeds them whole', async (_, bytes, program) => {
    const data = await read(bytes);
    expect(data.id).toMatch(/^seller-[0-9a-f]{8}$/);
    expect(data.glyphs.A!.d).toContain('M');
    expect(data.glyphs[' ']!.d).toBe('');
    const doc = await createDocument({ title: 't', author: '', creationDate: new Date(0), fonts: { [data.id]: bytes } });
    const page = addPage(doc, { trim: { width: 6, height: 9 }, bleed: false } as never);
    page.text('Puzzle Book', { x: 40, y: 400, font: data.id, size: 24 });
    const out = await doc.save();
    const [font] = (await inspectPdf(out)).fonts;
    expect(font!.subset).toBe(false);
    expect(Buffer.from(font!.fontFile!).equals(Buffer.from(program))).toBe(true);
    expect([...font!.toUnicode.values()].join('')).toContain('P');
  });

  it('names what a font lacks rather than drawing it blank', async () => {
    const data = await read(otf([...PDF_CHARSET].filter((c) => c !== 'é' && c !== '—').join('')));
    expect(data.glyphs['é']).toBeUndefined();
    expect(data.glyphs['—']).toBeUndefined();
  });

  it('treats a letter that would draw nothing as missing', async () => {
    const data = await read(withBlankGlyph('é'));
    expect(data.glyphs['é']).toBeUndefined();
    expect(data.glyphs.e).toBeDefined();
  });

  it('refuses a symbol font, whose letters are pictures', async () => {
    await expect(read(withSymbolCmap(atkinson()))).rejects.toThrow(/symbol/);
  });

  it('refuses a CID-keyed CFF font, whose glyphs a PDF would number differently', async () => {
    await expect(read(otf(undefined, { cid: true }))).rejects.toThrow(/CID/);
  });

  it.each([
    ['ttcf', /collection/],
    ['wOFF', /WOFF/],
    ['wOF2', /WOFF/],
    ['%PDF', /isn’t a TTF or OTF/],
    ['\0\x01\0\0', /damaged|outlines/],
    ['OTTO', /damaged|outlines/],
  ])('refuses a %j file plainly', async (tag, message) => {
    await expect(read(header(tag))).rejects.toThrow(message);
  });

  it('refuses a truncated font, a huge one and one without letters', async () => {
    await expect(read(atkinson().slice(0, 4000))).rejects.toThrow(/damaged|outlines|letters/);
    await expect(read(new Uint8Array(SELLER_FONT_MAX_BYTES + 1))).rejects.toThrow(/larger/);
    await expect(read(otf(' 0123456789'))).rejects.toThrow(/Latin letters/);
  });

  it('refuses variable and colour fonts', async () => {
    await expect(read(withTable(atkinson(), 'fvar'))).rejects.toThrow(/variable/);
    await expect(read(withTable(atkinson(), 'COLR'))).rejects.toThrow(/colour/);
  });

  it('honours the embedding permission bits', async () => {
    await expect(read(withFsType(atkinson(), 0x0002))).rejects.toThrow(/restricted/);
    await expect(read(withFsType(atkinson(), 0x0200))).rejects.toThrow(/restricted/);
    // Preview-and-print, editable and no-subsetting (we embed whole) are allowed.
    for (const bits of [0x0004, 0x0008, 0x0100]) await expect(read(withFsType(atkinson(), bits))).resolves.toHaveProperty('glyphs');
  });
});
