import { PDFDocument } from 'pdf-lib';
import { site } from '@config/site';
import { inToPt, interiorPageSize, type TrimSize } from '@lib/kdp';
import { fontkit, fontMetrics, PDF_FONT_FEATURES, PDF_FONTS, type FontBytes, type PdfFont, type PdfFontId } from './fonts';
import { PdfPage } from './page';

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

/** A PDF page size: a KDP trim, exactly, or with bleed on the top, bottom and outside edge. */
export interface PageSize {
  trim: TrimSize;
  bleed: boolean;
}

/** Page width and height in points. */
export function pageSizePt({ trim, bleed }: PageSize): { width: number; height: number } {
  const size = interiorPageSize(trim, { bleed });
  return { width: inToPt(size.width), height: inToPt(size.height) };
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
  for (const id of Object.keys(PDF_FONTS) as PdfFontId[]) {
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
