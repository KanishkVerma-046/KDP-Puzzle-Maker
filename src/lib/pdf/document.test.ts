import { describe, expect, it } from 'vitest';
import { site } from '@config/site';
import { getTrim, inToPt } from '@lib/kdp';
import { addPage, createDocument, pageSizePt } from '@lib/pdf';
import { inspectPdf, loadFontBytes, pdfProblems } from './__tests__/harness';

const FIXED_DATE = new Date('2026-01-01T00:00:00Z');
const fonts = loadFontBytes(['geist-regular']);

async function samplePdf(creationDate = FIXED_DATE) {
  const doc = await createDocument({ title: 'Word Search Book', author: 'A. Seller', subject: 'Puzzles', creationDate, fonts });
  const page = addPage(doc, { trim: getTrim('6x9'), bleed: false });
  page.text('Puzzle 1', { x: 72, y: 600, font: 'geist-regular', size: 12 });
  page.line({ x: 72, y: 590 }, { x: 300, y: 590 }, { width: 0.75 });
  return doc.save();
}

describe('createDocument', () => {
  it('sets the metadata; producer and creator are the site name', async () => {
    const pdf = await inspectPdf(await samplePdf());
    expect(pdf).toMatchObject({
      title: 'Word Search Book',
      author: 'A. Seller',
      subject: 'Puzzles',
      producer: site.name,
      creator: site.name,
    });
  });

  it('gives byte-identical PDFs for the same input and date', async () => {
    expect(await samplePdf()).toEqual(await samplePdf());
  });

  it('writes the creation date into the file', async () => {
    expect(await samplePdf(new Date('2026-02-01T00:00:00Z'))).not.toEqual(await samplePdf());
  });

  it('throws when asked for a font it was not given', async () => {
    const doc = await createDocument({ title: 'T', author: 'A', creationDate: FIXED_DATE, fonts });
    expect(() => doc.font('atkinson-bold')).toThrow(/atkinson-bold/);
  });
});

describe('addPage', () => {
  it('makes the page exactly the trim size, or trim plus bleed', async () => {
    const doc = await createDocument({ title: 'T', author: 'A', creationDate: FIXED_DATE, fonts: {} });
    const sizes = [
      { trim: getTrim('8.5x11'), bleed: false },
      { trim: getTrim('6x9'), bleed: true },
      { trim: getTrim('5.06x7.81'), bleed: false },
    ];
    for (const size of sizes) addPage(doc, size);
    const pdf = await inspectPdf(await doc.save());
    expect(pdfProblems(pdf, sizes.map(pageSizePt))).toEqual([]);
    expect(pdf.pages[0]!.mediaBox).toEqual({ x: 0, y: 0, width: 612, height: 792 });
    expect(pdf.pages[1]!.mediaBox).toEqual({ x: 0, y: 0, width: inToPt(6.125), height: inToPt(9.25) });
  });
});
