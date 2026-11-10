import type { PdfDocument } from './document';
import { PdfPage } from './page';

/**
 * A page in 'template' mode, where colour and transparency are allowed: the cover
 * template (a design guide, deleted before the cover is exported). Interiors and
 * printables never use it (`template-mode.test.ts` scans for that). Size in points.
 */
export function addTemplatePage(doc: PdfDocument, { width, height }: { width: number; height: number }): PdfPage {
  return new PdfPage(doc, doc.pdf.addPage([width, height]), 'template');
}
