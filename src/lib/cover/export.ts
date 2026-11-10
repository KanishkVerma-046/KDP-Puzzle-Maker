import { getTrim } from '@lib/kdp';
import { coverTemplate } from './template';
import type { PdfClient } from '@lib/workers/pdf-client';
import { TEMPLATE_MIME, templateFileName, type TemplateBook, type TemplateFormat } from './files';

/*
 * Makes one cover template download in the browser. Pages load this module only when a
 * download button is pressed, and it loads only what the format needs: the PDF worker
 * (pdf-lib, fontkit, the Geist TTFs) for the PDF, through createPdfClient like every
 * other PDF; the canvas strip renderer and PNG encoder for a PNG (main thread: it needs a
 * canvas and the page's font); the SVG writer for an SVG.
 */

export interface TemplateFile {
  blob: Blob;
  fileName: string;
}

export interface MakeTemplateOptions {
  signal?: AbortSignal;
  /** PNG only: the rows drawn so far. */
  onProgress?: (done: number, total: number) => void;
  /** PNG only: the CSS font family for the labels (the page's Geist). */
  fontFamily?: string;
  /** PDF only: a fixed date for byte-identical files (browser checks). */
  creationDate?: Date;
}

/** The page's PDF worker, started on the first PDF template and kept for the next. */
let pdfClient: PdfClient | null = null;

export async function makeCoverTemplate(format: TemplateFormat, book: TemplateBook, options: MakeTemplateOptions = {}): Promise<TemplateFile> {
  const template = coverTemplate({ trim: getTrim(book.trim), pageCount: book.pageCount, paper: book.paper });
  const fileName = templateFileName(format, { ...book, pageCount: template.pageCount });
  const { signal } = options;
  if (format === 'pdf') {
    const { createPdfClient } = await import('@lib/workers/pdf-client');
    pdfClient ??= createPdfClient();
    const bytes = await pdfClient.exportCoverTemplate(
      { trim: book.trim, pageCount: template.pageCount, paper: book.paper, ...(options.creationDate && { creationDate: options.creationDate.toISOString() }) },
      { ...(signal && { signal }) },
    );
    return { blob: new Blob([bytes as BlobPart], { type: TEMPLATE_MIME.pdf }), fileName };
  }
  if (format === 'svg') {
    const { templateSvg } = await import('./svg');
    return { blob: new Blob([templateSvg(template, { background: 'transparent' })], { type: TEMPLATE_MIME.svg }), fileName };
  }
  const { templatePng } = await import('./raster');
  const blob = await templatePng(template, {
    background: format === 'png-white' ? 'white' : 'transparent',
    ...(options.fontFamily && { fontFamily: options.fontFamily }),
    ...(options.onProgress && { onProgress: options.onProgress }),
    ...(signal && { signal }),
  });
  return { blob, fileName };
}
