import { decodePDFRawStream, PDFDict, PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { getTrim } from '@lib/kdp';
import { addPage, createDocument, LARGE_PRINT_MIN_FONT_PT, PdfGuardError, SHADES, type DrawnElement, type Shade } from '@lib/pdf';
import { elementProblems, loadFontBytes } from './__tests__/harness';

const FIXED_DATE = new Date('2026-01-01T00:00:00Z');
const fonts = loadFontBytes(['geist-regular']);

async function newPage(record = true) {
  const doc = await createDocument({ title: 'T', author: 'A', creationDate: FIXED_DATE, fonts, record });
  return addPage(doc, { trim: getTrim('6x9'), bleed: false });
}

describe('KDP guards', () => {
  it('rejects lines under 0.75 pt and accepts 0.75 pt', async () => {
    const page = await newPage();
    expect(() => page.line({ x: 0, y: 0 }, { x: 10, y: 0 }, { width: 0.74 })).toThrow(PdfGuardError);
    expect(() => page.rect({ x: 0, y: 0, width: 10, height: 10 }, { stroke: { width: 0.5 } })).toThrow(/0\.75\u00A0pt/);
    expect(() => page.line({ x: 0, y: 0 }, { x: 10, y: 0 }, { width: 0.75 })).not.toThrow();
  });

  it('rejects greys lighter than 10% and shades outside SHADES', async () => {
    const page = await newPage();
    const box = { x: 0, y: 0, width: 10, height: 10 };
    expect(() => page.fill(box, 0.05 as Shade)).toThrow(/10% minimum/);
    expect(() => page.fill(box, 0.42 as Shade)).toThrow(/SHADES/);
    expect(() => page.line({ x: 0, y: 0 }, { x: 1, y: 1 }, { width: 1, shade: 0.08 as Shade })).toThrow(PdfGuardError);
    for (const shade of Object.values(SHADES)) expect(() => page.fill(box, shade)).not.toThrow();
  });

  it('rejects text under 7 pt and accepts 7 pt', async () => {
    const page = await newPage();
    expect(() => page.text('A', { x: 10, y: 10, font: 'geist-regular', size: 6.9 })).toThrow(/7\u00A0pt/);
    expect(() => page.text('A', { x: 10, y: 10, font: 'geist-regular', size: 7 })).not.toThrow();
  });

  it('rejects characters the font has no glyph for', async () => {
    const page = await newPage();
    expect(() => page.text('猫 cat', { x: 10, y: 10, font: 'geist-regular', size: 10 })).toThrow(/"猫"/);
  });

  it('rejects non-finite coordinates', async () => {
    const page = await newPage();
    expect(() => page.line({ x: 0, y: NaN }, { x: 10, y: 0 }, { width: 1 })).toThrow(PdfGuardError);
  });
});

describe('recording', () => {
  it('records each element with its bounding box, including half the stroke', async () => {
    const page = await newPage();
    page.line({ x: 10, y: 20 }, { x: 110, y: 20 }, { width: 1 });
    page.fill({ x: 5, y: 5, width: 20, height: 10 }, SHADES.light);
    page.text('Hi', { x: 50, y: 100, font: 'geist-regular', size: 10 });
    const [line, fill, text] = page.elements;
    expect(line).toEqual({ kind: 'path', bbox: { x: 9.5, y: 19.5, width: 101, height: 1 }, stroke: { width: 1, shade: 1 } });
    expect(fill).toEqual({ kind: 'path', bbox: { x: 5, y: 5, width: 20, height: 10 }, fill: SHADES.light });
    expect(text).toMatchObject({ kind: 'text', text: 'Hi', size: 10, font: 'geist-regular' });
    expect(text!.bbox.x).toBe(50);
    expect(text!.bbox.y).toBeLessThan(100);
    expect(text!.bbox.y + text!.bbox.height).toBeGreaterThan(100 + 7);
  });

  it('records a polyline around all its points and needs at least two', async () => {
    const page = await newPage();
    page.polyline(
      [
        { x: 10, y: 10 },
        { x: 40, y: 30 },
        { x: 20, y: 50 },
      ],
      { width: 2 },
      { closed: true },
    );
    expect(page.elements[0]!.bbox).toEqual({ x: 9, y: 9, width: 32, height: 42 });
    expect(() => page.polyline([{ x: 0, y: 0 }], { width: 1 })).toThrow(PdfGuardError);
  });

  it('records nothing unless the document records', async () => {
    const page = await newPage(false);
    page.line({ x: 10, y: 20 }, { x: 110, y: 20 }, { width: 1 });
    expect(page.elements).toEqual([]);
  });

  it('lets the harness find elements outside the box, thin lines, small text and bad fills', async () => {
    const page = await newPage();
    page.line({ x: 0, y: 50 }, { x: 100, y: 50 }, { width: 1 });
    const box = { x: 10, y: 10, width: 200, height: 200 };
    expect(elementProblems(page.elements, box)).toEqual([expect.stringMatching(/outside the box/)]);
    const forged = [
      { kind: 'path' as const, bbox: { x: 20, y: 20, width: 5, height: 5 }, stroke: { width: 0.5, shade: SHADES.black } },
      { kind: 'path' as const, bbox: { x: 20, y: 20, width: 5, height: 5 }, fill: 0.05 as Shade },
      { kind: 'text' as const, bbox: { x: 20, y: 20, width: 5, height: 5 }, text: 'a', font: 'geist-regular' as const, size: 6, shade: SHADES.black },
    ];
    expect(elementProblems(forged, box)).toEqual([
      expect.stringMatching(/0\.5 pt line/),
      expect.stringMatching(/fills at shade 0\.05/),
      expect.stringMatching(/6 pt/),
    ]);
  });
});

describe('answer marks, credits and caps', () => {
  const box = { x: 0, y: 0, width: 400, height: 600 };

  it('draws text in a grey shade and records the shade and role', async () => {
    const page = await newPage();
    page.text('5', { x: 50, y: 100, font: 'geist-regular', size: 10, shade: SHADES.dark, role: 'answer' });
    page.text('A', { x: 70, y: 100, font: 'geist-regular', size: 10 });
    expect(page.elements[0]).toMatchObject({ kind: 'text', shade: SHADES.dark, role: 'answer' });
    expect(page.elements[1]).toMatchObject({ kind: 'text', shade: SHADES.black });
    expect(page.elements[1]).not.toHaveProperty('role');
    expect(() => page.text('A', { x: 1, y: 1, font: 'geist-regular', size: 10, shade: 0.05 as Shade })).toThrow(PdfGuardError);
  });

  it('records a path role', async () => {
    const page = await newPage();
    page.line({ x: 10, y: 20 }, { x: 110, y: 20 }, { width: 1, shade: SHADES.dark }, { role: 'answer' });
    expect(page.elements[0]).toMatchObject({ role: 'answer', stroke: { shade: SHADES.dark } });
  });

  it('draws square and round caps when asked (butt by default), recording half the width past each end', async () => {
    const page = await newPage();
    page.line({ x: 10, y: 20 }, { x: 110, y: 20 }, { width: 2 }, { cap: 'square' });
    page.line({ x: 10, y: 30 }, { x: 110, y: 30 }, { width: 2 }, { cap: 'round' });
    page.line({ x: 10, y: 40 }, { x: 110, y: 40 }, { width: 2 });
    expect(page.elements[0]!.bbox).toEqual({ x: 9, y: 19, width: 102, height: 2 });
    const pdf = await PDFDocument.load(await page.doc.save());
    const contents = pdf.getPages()[0]!.node.Contents()!;
    const streams = 'asArray' in contents ? contents.asArray().map((ref) => pdf.context.lookup(ref)) : [contents];
    const ops = streams
      .map((s) => new TextDecoder().decode(s instanceof PDFRawStream ? decodePDFRawStream(s).decode() : new Uint8Array()))
      .join('\n');
    expect([...ops.matchAll(/\b([0-2]) J\b/g)].map((m) => m[1])).toEqual(['2', '1', '0']);
  });

  it('lets the harness require the 60% shade for answer marks and black for everything else', () => {
    const at = { x: 20, y: 20, width: 5, height: 5 };
    const elements: DrawnElement[] = [
      { kind: 'path', bbox: at, stroke: { width: 1, shade: SHADES.mid }, role: 'answer' },
      { kind: 'text', bbox: at, text: '4', font: 'geist-regular', size: 9, shade: SHADES.black, role: 'answer' },
      { kind: 'text', bbox: at, text: 'B', font: 'geist-regular', size: 9, shade: SHADES.dark },
      { kind: 'path', bbox: at, stroke: { width: 1, shade: SHADES.dark }, role: 'answer' },
    ];
    expect(elementProblems(elements, box)).toEqual([
      expect.stringMatching(/answer mark.*0\.3/),
      expect.stringMatching(/answer mark.*1/),
      expect.stringMatching(/text "B".*not black/),
    ]);
  });

  it('lets the harness require large-print sizes for every text item but the credit line', () => {
    const at = { x: 20, y: 20, width: 5, height: 5 };
    const text = (size: number, role?: 'credit') => ({ kind: 'text' as const, bbox: at, text: 'x', font: 'atkinson-regular' as const, size, shade: SHADES.black, ...(role && { role }) });
    expect(LARGE_PRINT_MIN_FONT_PT).toBe(16);
    expect(elementProblems([text(16), text(8, 'credit')], box, { largePrint: true })).toEqual([]);
    expect(elementProblems([text(15.9)], box, { largePrint: true })).toEqual([expect.stringMatching(/15\.9 pt.*large print/)]);
    expect(elementProblems([text(15.9)], box)).toEqual([]);
  });
});

describe('fonts on a page', () => {
  it('registers each font once per page, however many text items use it', async () => {
    const doc = await createDocument({ title: 'T', author: 'A', creationDate: FIXED_DATE, fonts: loadFontBytes(['geist-regular', 'geist-medium']) });
    const page = addPage(doc, { trim: getTrim('6x9'), bleed: false });
    for (let i = 0; i < 30; i++) {
      page.text('A', { x: 20 + i * 10, y: 100, font: 'geist-regular', size: 10 });
      page.text('B', { x: 20 + i * 10, y: 120, font: 'geist-medium', size: 10 });
    }
    const pdf = await PDFDocument.load(await doc.save());
    const fontDict = pdf.getPages()[0]!.node.Resources()!.lookup(PDFName.of('Font'), PDFDict);
    expect(fontDict.keys()).toHaveLength(2);
  });
});

describe('colour', () => {
  it('draws everything in DeviceGray', async () => {
    const page = await newPage();
    page.line({ x: 10, y: 20 }, { x: 110, y: 20 }, { width: 1, shade: SHADES.dark });
    page.rect({ x: 5, y: 5, width: 20, height: 10 }, { stroke: { width: 1 }, fill: SHADES.light });
    page.text('Hi', { x: 50, y: 100, font: 'geist-regular', size: 10 });
    const pdf = await PDFDocument.load(await page.doc.save());
    const contents = pdf.getPages()[0]!.node.Contents()!;
    const streams = 'asArray' in contents ? contents.asArray().map((ref) => pdf.context.lookup(ref)) : [contents];
    const ops = streams
      .map((s) => new TextDecoder().decode(s instanceof PDFRawStream ? decodePDFRawStream(s).decode() : new Uint8Array()))
      .join('\n');
    expect(ops).toMatch(/\bG\b/);
    expect(ops).toMatch(/\bg\b/);
    expect(ops).not.toMatch(/\b(rg|RG|k|K|sc|SC|scn|SCN|cs|CS)\b/);
  });
});
