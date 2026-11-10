import { site } from '@config/site';
import { inToPt } from '@lib/kdp';
import { templateDrawing, type Fill, type Line, type TemplateColor } from '@lib/cover/drawing';
import { drawnText, TEMPLATE_FONTS, type CoverTemplate } from '@lib/cover/template';
import { createDocument, type PdfDocument } from './document';
import type { FontBytes, PdfFontId } from './fonts';
import type { PdfColor, PdfPage, Stroke } from './page';
import { addTemplatePage } from './template-page';

/*
 * The cover template as a one-page PDF, exactly the full cover's size (MediaBox in
 * points), drawn in colour on a 'template' page with Geist embedded. It is a design guide
 * to place on a locked top layer, never a cover to upload.
 */

/** The fonts the template uses (fetch these, then pass their bytes). */
export const COVER_TEMPLATE_FONTS: readonly PdfFontId[] = [...new Set(Object.values(TEMPLATE_FONTS))];

const toColor = (color: TemplateColor, opacity?: number): PdfColor => ({ rgb: color.rgb, ...(opacity !== undefined && opacity < 1 && { opacity }) });
const toStroke = (line: Line): Stroke => ({ width: line.width, color: toColor(line.color), ...(line.dash && { dash: line.dash }) });
const toFill = (fill: Fill): PdfColor => toColor(fill.color, fill.opacity);

/** Draws the template on a template page; inches with y down become points with y up. */
export function drawCoverTemplate(page: PdfPage, template: CoverTemplate): void {
  const H = template.height;
  const X = (inches: number) => inToPt(inches);
  const Y = (inches: number) => inToPt(H - inches);
  for (const op of templateDrawing(template)) {
    if (op.kind === 'rect') {
      const { x, y, width, height } = op.box;
      page.rect(
        { x: X(x), y: Y(y + height), width: inToPt(width), height: inToPt(height) },
        { ...(op.fill && { fillColor: toFill(op.fill) }), ...(op.stroke && { stroke: toStroke(op.stroke) }) },
      );
    } else if (op.kind === 'line') {
      page.line({ x: X(op.x1), y: Y(op.y1) }, { x: X(op.x2), y: Y(op.y2) }, toStroke(op.stroke));
    } else {
      const { label } = op;
      const font = page.doc.font(TEMPLATE_FONTS[label.weight]);
      const text = drawnText(label.text);
      const offset = label.anchor === 'middle' ? font.pdfFont.widthOfTextAtSize(text, label.size) / 2 : 0;
      // Turned clockwise the text runs down the page, so a centred label starts above its middle.
      const x = X(label.x) - (label.vertical ? 0 : offset);
      const y = Y(label.y) + (label.vertical ? offset : 0);
      page.text(text, { x, y, font: TEMPLATE_FONTS[label.weight], size: label.size, color: toColor(op.color), ...(label.vertical && { turn: 'clockwise' as const }) });
    }
  }
}

export interface CoverTemplatePdfOptions {
  fonts: FontBytes;
  /** Fixed for byte-identical files; default now. */
  creationDate?: Date;
  record?: boolean;
}

/** The template document (one page), before saving: tests read its page. */
export async function coverTemplateDocument(template: CoverTemplate, { fonts, creationDate, record = false }: CoverTemplatePdfOptions): Promise<{ doc: PdfDocument; page: PdfPage }> {
  const doc = await createDocument({
    title: `KDP paperback cover template, ${template.trim.label}, ${template.pageCount} pages`,
    author: site.name,
    subject: 'Cover template: a design guide. Hide or delete it before exporting your cover.',
    fonts,
    record,
    ...(creationDate && { creationDate }),
  });
  const page = addTemplatePage(doc, { width: inToPt(template.width), height: inToPt(template.height) });
  drawCoverTemplate(page, template);
  return { doc, page };
}

export async function coverTemplatePdf(template: CoverTemplate, options: CoverTemplatePdfOptions): Promise<Uint8Array> {
  const { doc } = await coverTemplateDocument(template, options);
  return doc.save();
}
