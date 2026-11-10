import { describe, expect, it } from 'vitest';
import { getTrim, inToPt } from '@lib/kdp';
import { coverTemplate, drawnText, GUIDE_NOTE } from '@lib/cover/template';
import { inspectPdf, loadFontBytes } from './__tests__/harness';
import { COVER_TEMPLATE_FONTS, coverTemplateDocument, coverTemplatePdf } from './cover-template';
import { addPage, createDocument } from './document';
import { PdfGuardError } from './guards';
import { addTemplatePage } from './template-page';

const fonts = loadFontBytes(COVER_TEMPLATE_FONTS);
const date = new Date('2026-11-10T00:00:00Z');

describe('cover template PDF', () => {
  it.each([
    ['6x9', 120, 'black-white'],
    ['8.5x11', 550, 'black-cream'],
    ['5x8', 24, 'black-white'],
  ] as const)('%s, %i pages, %s: one page, MediaBox = the full cover in points, fonts embedded', async (trimId, pages, paper) => {
    const template = coverTemplate({ trim: getTrim(trimId), pageCount: pages, paper });
    const pdf = await inspectPdf(await coverTemplatePdf(template, { fonts, creationDate: date }));
    expect(pdf.pageCount).toBe(1);
    const box = pdf.pages[0]!.mediaBox;
    expect(box.x).toBe(0);
    expect(box.y).toBe(0);
    expect(box.width).toBeCloseTo(inToPt(template.width), 3);
    expect(box.height).toBeCloseTo(inToPt(template.height), 3);
    expect(pdf.fonts.length).toBeGreaterThan(0);
    for (const font of pdf.fonts) {
      expect(font.subset).toBe(true);
      expect(font.fontFile?.length).toBeGreaterThan(0);
    }
    expect(pdf.title).toContain('cover template');
  });

  it('draws every label inside the page, in colour, with the guide note', async () => {
    const template = coverTemplate({ trim: getTrim('6x9'), pageCount: 120, paper: 'black-white' });
    const { page } = await coverTemplateDocument(template, { fonts, creationDate: date, record: true });
    const texts = page.elements.filter((e) => e.kind === 'text');
    expect(texts.map((e) => e.kind === 'text' && e.text).join(' ')).toContain(GUIDE_NOTE.split(' ')[0]);
    expect(texts).toHaveLength(template.labels.length);
    expect(page.elements.every((e) => e.colored)).toBe(true);
    for (const e of page.elements) {
      expect(e.bbox.x).toBeGreaterThanOrEqual(-1);
      expect(e.bbox.y).toBeGreaterThanOrEqual(-1);
      expect(e.bbox.x + e.bbox.width).toBeLessThanOrEqual(page.width + 1);
      expect(e.bbox.y + e.bbox.height).toBeLessThanOrEqual(page.height + 1);
    }
    // The spine label is turned to read top to bottom, centred on the spine.
    const spine = texts.find((e) => e.kind === 'text' && e.text === 'Spine 0.2702 in (6.86 mm)');
    expect(spine).toBeDefined();
    expect(spine!.bbox.height).toBeGreaterThan(spine!.bbox.width);
    const centre = inToPt(template.panels.spine.x + template.panels.spine.width / 2);
    expect(Math.abs(spine!.bbox.x + spine!.bbox.width / 2 - centre)).toBeLessThan(2);
    expect(drawnText(template.labels.at(-1)!.text)).toBe('Spine 0.2702 in (6.86 mm)');
  });

  it('is byte-identical for the same template and date', async () => {
    const template = coverTemplate({ trim: getTrim('6x9'), pageCount: 120, paper: 'black-white' });
    const a = await coverTemplatePdf(template, { fonts, creationDate: date });
    const b = await coverTemplatePdf(template, { fonts, creationDate: date });
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
  });
});

describe("the PDF writer's template mode", () => {
  it('refuses colour on an interior page', async () => {
    const doc = await createDocument({ title: 't', author: 'a', fonts: loadFontBytes(['geist-regular']) });
    const page = addPage(doc, { trim: getTrim('6x9'), bleed: false });
    expect(page.mode).toBe('interior');
    expect(() => page.rect({ x: 10, y: 10, width: 10, height: 10 }, { fillColor: { rgb: [1, 0, 0] } })).toThrow(PdfGuardError);
    expect(() => page.line({ x: 0, y: 0 }, { x: 10, y: 0 }, { width: 1, color: { rgb: [1, 0, 0] } })).toThrow(/template pages/);
    expect(() => page.text('A', { x: 10, y: 10, font: 'geist-regular', size: 9, color: { rgb: [0, 0, 1] } })).toThrow(/template pages/);
  });

  it('allows colour and transparency on a template page, and keeps the other guards', async () => {
    const doc = await createDocument({ title: 't', author: 'a', fonts: loadFontBytes(['geist-regular']) });
    const page = addTemplatePage(doc, { width: 200, height: 100 });
    expect(page.mode).toBe('template');
    page.rect({ x: 10, y: 10, width: 10, height: 10 }, { fillColor: { rgb: [1, 0, 0], opacity: 0.3 }, stroke: { width: 1, color: { rgb: [0, 0, 1] }, dash: [4, 3] } });
    expect(() => page.line({ x: 0, y: 0 }, { x: 10, y: 0 }, { width: 0.5, color: { rgb: [1, 0, 0] } })).toThrow(/minimum/);
    expect(() => page.text('A', { x: 10, y: 10, font: 'geist-regular', size: 6, color: { rgb: [0, 0, 1] } })).toThrow(/minimum/);
    expect(() => page.rect({ x: 0, y: 0, width: 1, height: 1 }, { fillColor: { rgb: [2, 0, 0] } })).toThrow(/RGB/);
    expect(() => page.rect({ x: 0, y: 0, width: 1, height: 1 }, { fillColor: { rgb: [1, 0, 0], opacity: 0 } })).toThrow(/Opacity/);
  });
});
