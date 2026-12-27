import { PDFDocument } from 'pdf-lib';
import { site } from '@config/site';
import { fontkit } from './fontkit';
import { fontMetrics, PDF_FONT_FEATURES, PDF_FONTS, type BuiltInFontId, type FontBytes, type PdfFont, type PdfFontId } from './fonts';
import { PdfPage } from './page';
import { pageSizePt, type PageSize } from './page-size';
import { fontTable, isSellerFont, SELLER_FONT_FEATURES } from './seller-font';

export { pageSizePt, type PageSize } from './page-size';

export interface DocumentOptions {
  title: string;
  author: string;
  subject?: string;
  /** Creation and modification date; pass a fixed one for byte-identical output. Default: now. */
  creationDate?: Date;
  /** Font files by id. Each one passed is embedded (subset to the glyphs used). */
  fonts: FontBytes;
  /** Record every drawn element's bounding box on its page (tests and the verification harness). */
  record?: boolean;
}

export interface PdfDocument {
  readonly pdf: PDFDocument;
  readonly record: boolean;
  /** An embedded font; throws if its bytes weren't passed to createDocument. */
  font(id: PdfFontId): PdfFont;
  save(): Promise<Uint8Array>;
}

export async function createDocument({
  title,
  author,
  subject,
  creationDate = new Date(),
  fonts,
  record = false,
}: DocumentOptions): Promise<PdfDocument> {
  const pdf = await PDFDocument.create({ updateMetadata: false });
  pdf.registerFontkit(fontkit);
  pdf.setTitle(title);
  pdf.setAuthor(author);
  if (subject) pdf.setSubject(subject);
  pdf.setProducer(site.name);
  pdf.setCreator(site.name);
  pdf.setCreationDate(creationDate);
  pdf.setModificationDate(creationDate);

  const embedded = new Map<PdfFontId, PdfFont>();
  for (const id of Object.keys(PDF_FONTS) as BuiltInFontId[]) {
    const source = fonts[id];
    if (!source) continue;
    const bytes = source instanceof Uint8Array ? source : new Uint8Array(source);
    const { tag } = PDF_FONTS[id];
    const pdfFont = await pdf.embedFont(bytes, {
      subset: true,
      customName: `${tag}+${fontkit.create(bytes).postscriptName}`,
      features: PDF_FONT_FEATURES,
    });
    embedded.set(id, { ...fontMetrics(id), pdfFont });
  }
  // Seller fonts (R14), after the built-ins, so a book without one is byte-identical.
  for (const id of Object.keys(fonts).filter(isSellerFont)) {
    const source = fonts[id]!;
    const bytes = source instanceof Uint8Array ? source : new Uint8Array(source);
    const name = (fontkit.create(bytes).postscriptName ?? '').replace(/[^A-Za-z0-9-]/g, '') || 'SellerFont';
    // Whole, never subsetted: fontkit's subsetter writes unreadable CFF fonts and loses
    // letters from some TrueType ones.
    const pdfFont = await pdf.embedFont(bytes, { subset: false, customName: name, features: SELLER_FONT_FEATURES });
    const cff = fontTable(bytes, 'CFF ');
    // pdf-lib would write the whole OpenType file under the type of a bare CFF font, so
    // give it the CFF table alone. It offers no option for this.
    if (cff) (pdfFont as unknown as { embedder: { serializeFont(): Promise<Uint8Array> } }).embedder.serializeFont = () => Promise.resolve(cff);
    embedded.set(id, { ...fontMetrics(id), pdfFont });
  }

  return {
    pdf,
    record,
    font(id) {
      const font = embedded.get(id);
      if (!font) throw new Error(`Font "${id}" wasn't passed to createDocument.`);
      return font;
    },
    save: () => pdf.save(),
  };
}

/** Adds one page (never a spread) of the given size. */
export function addPage(doc: PdfDocument, size: PageSize): PdfPage {
  return addPageOfSize(doc, pageSizePt(size));
}

/** Adds one page of any size in points (home printing: Letter, A4). */
export function addPageOfSize(doc: PdfDocument, { width, height }: { width: number; height: number }): PdfPage {
  return new PdfPage(doc, doc.pdf.addPage([width, height]));
}
