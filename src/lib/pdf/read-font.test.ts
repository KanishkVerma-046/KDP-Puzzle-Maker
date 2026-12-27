import { describe, expect, it } from 'vitest';
import { PDF_CHARSET } from './fonts';
import { atkinson, otf, withFsType, withTable } from './__tests__/seller-fonts';
import { inspectPdf } from './__tests__/harness';
import { addPage, createDocument } from './document';
import { readSellerFont } from './read-font';
import { SELLER_FONT_MAX_BYTES } from './seller-font';

const read = (bytes: Uint8Array) => readSellerFont(bytes, 'mine.ttf');
const header = (tag: string) => Uint8Array.from([...tag, ...'\0'.repeat(60)].map((c) => c.charCodeAt(0)));

describe('readSellerFont', () => {
  it.each([
    ['TrueType outlines', atkinson()],
    ['CFF outlines', otf()],
  ])('reads %s, and the PDF embeds a subset of it', async (_, bytes) => {
    const data = await read(bytes);
    expect(data.id).toMatch(/^seller-[0-9a-f]{8}$/);
    expect(data.glyphs.A!.d).toContain('M');
    expect(data.glyphs[' ']!.d).toBe('');
    const doc = await createDocument({ title: 't', author: '', creationDate: new Date(0), fonts: { [data.id]: bytes } });
    const page = addPage(doc, { trim: { width: 6, height: 9 }, bleed: false } as never);
    page.text('Puzzle Book', { x: 40, y: 400, font: data.id, size: 24 });
    const out = await doc.save();
    const [font] = (await inspectPdf(out)).fonts;
    expect(font!.subset).toBe(true);
    expect(font!.fontFile!.length).toBeGreaterThan(0);
    expect(font!.fontFile!.length).toBeLessThan(bytes.length);
    expect([...font!.toUnicode.values()].join('')).toContain('P');
  });

  it('names what a font lacks rather than drawing it blank', async () => {
    const data = await read(otf([...PDF_CHARSET].filter((c) => c !== 'é' && c !== '—').join('')));
    expect(data.glyphs['é']).toBeUndefined();
    expect(data.glyphs['—']).toBeUndefined();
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
    // Preview-and-print and editable embedding are allowed.
    await expect(read(withFsType(atkinson(), 0x0004))).resolves.toMatchObject({ wholeOnly: false });
    await expect(read(withFsType(atkinson(), 0x0008))).resolves.toMatchObject({ wholeOnly: false });
    await expect(read(withFsType(atkinson(), 0x0100))).resolves.toMatchObject({ wholeOnly: true });
  });
});
