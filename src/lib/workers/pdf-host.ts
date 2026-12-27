/**
 * The PDF worker's logic without the Worker global (testable in Vitest): checks each
 * request, fetches the fonts it needs, then makes a printable (exportPrintable) or a whole
 * book (exportBookBytes: puzzles and pages, with progress and cancel) and posts the bytes
 * back. Also the main-thread fallback where Worker is missing.
 */
import { coverTemplate } from '@lib/cover/template';
import { getTrim } from '@lib/kdp';
import { creditDefault, exportPrintable, PdfFitError, PdfGuardError, printableFonts, type FontBytes, type PdfFontId } from '@lib/pdf';
import { COVER_TEMPLATE_FONTS, coverTemplatePdf } from '@lib/pdf/cover-template';
import { readSellerFont, SellerFontError } from '@lib/pdf/read-font';
import { BookExportError, exportBookBytes, type BookExportJob } from './book-export';
import { PDF_PROTOCOL_VERSION, type CoverTemplateRequest, type PdfErrorCode, type PdfEvent, type PrintableRequest } from './pdf-protocol';
import { yieldToEventLoop } from './yield';

/** Fetches font files by id. */
export type FontLoader = (ids: readonly PdfFontId[]) => Promise<FontBytes>;

class FontsUnavailable extends Error {}

export interface PdfHost {
  handle(message: unknown): Promise<void>;
}

export interface PdfHostOptions {
  /** Awaited between a book's puzzles and pages, so a cancel can arrive. Default: yield to the event loop. */
  pause?: () => Promise<void>;
}

export function createPdfHost(post: (event: PdfEvent, transfer?: Transferable[]) => void, loadFonts: FontLoader, { pause = yieldToEventLoop }: PdfHostOptions = {}): PdfHost {
  const fail = (id: string, code: PdfErrorCode, message: string, extra: Partial<Extract<PdfEvent, { type: 'error' }>> = {}) =>
    post({ type: 'error', protocolVersion: PDF_PROTOCOL_VERSION, id, code, message, ...extra });
  /** Book exports the page has cancelled; checked between puzzles and pages. */
  const cancelled = new Set<string>();

  async function printable(id: string, request: PrintableRequest) {
    try {
      const ids = printableFonts(request.kind, {
        largePrint: request.largePrint,
        includeAnswerPage: request.includeAnswerPage,
        credit: request.credit ?? creditDefault(request.pageSize),
      });
      const fonts = await loadFonts(ids).catch((error: unknown) => {
        throw new FontsUnavailable(error instanceof Error ? error.message : String(error));
      });
      const bytes = await exportPrintable({ ...request, fonts });
      // A copy that owns its whole buffer, so it can be transferred, not cloned.
      const buffer = bytes.slice().buffer;
      post({ type: 'done', protocolVersion: PDF_PROTOCOL_VERSION, id, bytes: buffer }, [buffer]);
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      if (error instanceof PdfFitError) fail(id, 'doesnt-fit', text);
      else if (error instanceof PdfGuardError) fail(id, 'guard', text);
      else if (error instanceof FontsUnavailable) fail(id, 'fonts', `The PDF fonts couldn’t be loaded: ${text}`);
      else fail(id, 'internal', text);
    }
  }

  /** A cover template: one colour page on a template page (src/lib/pdf/cover-template.ts). */
  async function coverTemplateFile(id: string, request: CoverTemplateRequest) {
    try {
      const fonts = await loadFonts(COVER_TEMPLATE_FONTS).catch((error: unknown) => {
        throw new FontsUnavailable(error instanceof Error ? error.message : String(error));
      });
      const template = coverTemplate({ trim: getTrim(request.trim), pageCount: request.pageCount, paper: request.paper });
      const bytes = await coverTemplatePdf(template, { fonts, ...(request.creationDate && { creationDate: new Date(request.creationDate) }) });
      const buffer = bytes.slice().buffer;
      post({ type: 'done', protocolVersion: PDF_PROTOCOL_VERSION, id, bytes: buffer }, [buffer]);
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      if (error instanceof PdfGuardError) fail(id, 'guard', text);
      else if (error instanceof FontsUnavailable) fail(id, 'fonts', `The PDF fonts couldn’t be loaded: ${text}`);
      else fail(id, 'internal', text);
    }
  }

  async function font(id: string, { fileName, bytes }: { fileName: string; bytes: ArrayBuffer }) {
    try {
      const data = await readSellerFont(new Uint8Array(bytes), fileName);
      post({ type: 'font-read', protocolVersion: PDF_PROTOCOL_VERSION, id, font: data });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      fail(id, error instanceof SellerFontError ? 'fonts' : 'internal', message);
    }
  }

  async function book(id: string, job: BookExportJob) {
    try {
      const { bytes, fileName, report } = await exportBookBytes(job, {
        loadFonts,
        pause,
        isCancelled: () => cancelled.has(id),
        onProgress: (progress) => post({ type: 'progress', protocolVersion: PDF_PROTOCOL_VERSION, id, progress }),
      });
      const buffer = bytes.slice().buffer;
      post({ type: 'book-done', protocolVersion: PDF_PROTOCOL_VERSION, id, bytes: buffer, fileName, report }, [buffer]);
    } catch (error) {
      if (error instanceof BookExportError) fail(id, error.code, error.message, error.details);
      else fail(id, 'internal', error instanceof Error ? error.message : String(error));
    } finally {
      cancelled.delete(id);
    }
  }

  return {
    async handle(message) {
      const m = (typeof message === 'object' && message !== null ? message : {}) as Record<string, unknown>;
      const id = typeof m.id === 'string' ? m.id : '';
      if (m.protocolVersion !== PDF_PROTOCOL_VERSION) {
        fail(id, 'protocol', `The page sent PDF protocol version ${String(m.protocolVersion)}, but this worker speaks version ${PDF_PROTOCOL_VERSION}. Reload the page.`);
        return;
      }
      const isObject = (v: unknown): v is object => typeof v === 'object' && v !== null;
      if (m.type === 'export' && isObject(m.printable)) return printable(id, m.printable as PrintableRequest);
      if (m.type === 'export-book' && isObject(m.book) && isObject((m.book as BookExportJob).wordLists)) return book(id, m.book as BookExportJob);
      if (m.type === 'export-cover-template' && isObject(m.template)) return coverTemplateFile(id, m.template as CoverTemplateRequest);
      if (m.type === 'read-font' && isObject(m.font)) return font(id, m.font as { fileName: string; bytes: ArrayBuffer });
      if (m.type === 'cancel') {
        cancelled.add(id);
        return;
      }
      fail(id, 'protocol', 'Expected an export request with a printable, an export-book request with a book, an export-cover-template request, or a cancel.');
    },
  };
}
