/**
 * Messages between the page and the PDF worker (pdf.worker.ts), which holds pdf-lib and
 * fontkit. It is a worker of its own, apart from the puzzle worker: cancelling a puzzle run
 * terminates that worker, and the PDF code (over 500 KB gzipped) must survive it.
 */
import type { PrintableInput, PrintableOptions } from '@lib/pdf';

export const PDF_PROTOCOL_VERSION = 1;

/** A single-page printable: exportPrintable's input without the font bytes (the worker fetches them). */
export type PrintableRequest = PrintableOptions & PrintableInput;

/** Page → worker. */
export interface PdfExportRequest {
  type: 'export';
  protocolVersion: number;
  id: string;
  printable: PrintableRequest;
}

/**
 * Why an export failed:
 * - `doesnt-fit`: the puzzle doesn't fit the page (the message says what to change).
 * - `guard`: a drawing broke a KDP guard (a renderer bug).
 * - `fonts`: the font files couldn't be fetched (offline?).
 * - `protocol`: a message had the wrong shape or version.
 * - `internal`: anything else.
 */
export type PdfErrorCode = 'doesnt-fit' | 'guard' | 'fonts' | 'protocol' | 'internal';

/** Worker → page. `ready` is sent once the PDF code has loaded. */
export type PdfEvent =
  | { type: 'ready'; protocolVersion: number }
  | { type: 'done'; protocolVersion: number; id: string; bytes: ArrayBuffer }
  | { type: 'error'; protocolVersion: number; id: string; code: PdfErrorCode; message: string };
