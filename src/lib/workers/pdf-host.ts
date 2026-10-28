/**
 * The PDF worker's logic without the Worker global (testable in Vitest): checks each
 * request, fetches the fonts the printable needs, calls exportPrintable and posts the
 * bytes back. Also the main-thread fallback where Worker is missing.
 */
import { creditDefault, exportPrintable, PdfFitError, PdfGuardError, printableFonts, type FontBytes, type PdfFontId } from '@lib/pdf';
import { PDF_PROTOCOL_VERSION, type PdfErrorCode, type PdfEvent, type PrintableRequest } from './pdf-protocol';

/** Fetches font files by id. */
export type FontLoader = (ids: readonly PdfFontId[]) => Promise<FontBytes>;

class FontsUnavailable extends Error {}

export interface PdfHost {
  handle(message: unknown): Promise<void>;
}

export function createPdfHost(post: (event: PdfEvent, transfer?: Transferable[]) => void, loadFonts: FontLoader): PdfHost {
  const fail = (id: string, code: PdfErrorCode, message: string) =>
    post({ type: 'error', protocolVersion: PDF_PROTOCOL_VERSION, id, code, message });

  return {
    async handle(message) {
      const m = (typeof message === 'object' && message !== null ? message : {}) as {
        type?: unknown;
        protocolVersion?: unknown;
        id?: unknown;
        printable?: unknown;
      };
      const id = typeof m.id === 'string' ? m.id : '';
      if (m.protocolVersion !== PDF_PROTOCOL_VERSION) {
        fail(id, 'protocol', `The page sent PDF protocol version ${String(m.protocolVersion)}, but this worker speaks version ${PDF_PROTOCOL_VERSION}. Reload the page.`);
        return;
      }
      if (m.type !== 'export' || typeof m.printable !== 'object' || m.printable === null) {
        fail(id, 'protocol', 'Expected an export request with a printable.');
        return;
      }
      const printable = m.printable as PrintableRequest;
      try {
        const ids = printableFonts(printable.kind, {
          largePrint: printable.largePrint,
          includeAnswerPage: printable.includeAnswerPage,
          credit: printable.credit ?? creditDefault(printable.pageSize),
        });
        const fonts = await loadFonts(ids).catch((error: unknown) => {
          throw new FontsUnavailable(error instanceof Error ? error.message : String(error));
        });
        const bytes = await exportPrintable({ ...printable, fonts });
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
    },
  };
}
