/**
 * Messages between the page and the PDF worker (pdf.worker.ts), which holds pdf-lib and
 * fontkit, and for books the engines too. It is a worker of its own, apart from the puzzle
 * worker: cancelling a puzzle run terminates that worker, and the PDF code (over 500 KB
 * gzipped) must survive it.
 */
import type { BookExportProgress } from '@lib/book/export';
import type { BookIssue } from '@lib/book/layout';
import type { PreflightReport } from '@lib/book/preflight';
import type { BookPuzzleRef } from '@lib/book/render';
import type { InkPaperId } from '@lib/kdp';
import type { PrintableInput, PrintableOptions } from '@lib/pdf';
import type { SellerFontData } from '@lib/pdf/seller-font';
import type { BookExportJob } from './book-export';

export const PDF_PROTOCOL_VERSION = 4;

/** A single-page printable: exportPrintable's input without the font bytes (the worker fetches them). */
export type PrintableRequest = PrintableOptions & PrintableInput;

/** A paperback cover template (T23): the book it is for, and a fixed date for byte-identical files. */
export interface CoverTemplateRequest {
  /** A trim id ("6x9"). */
  trim: string;
  /** The even page count KDP prints. */
  pageCount: number;
  paper: InkPaperId;
  /** ISO date; default now. */
  creationDate?: string;
}

/** Page → worker. */
export type PdfRequest =
  | { type: 'export'; protocolVersion: number; id: string; printable: PrintableRequest }
  /** A whole book: the spec and its theme lists' words (the worker fetches only fonts). */
  | { type: 'export-book'; protocolVersion: number; id: string; book: BookExportJob }
  /** A cover template PDF (one page, colour: a design guide, not an interior). */
  | { type: 'export-cover-template'; protocolVersion: number; id: string; template: CoverTemplateRequest }
  /** Reads a seller's font file (R14): answered by `font-read`, or an error with code `fonts`. */
  | { type: 'read-font'; protocolVersion: number; id: string; font: { fileName: string; bytes: ArrayBuffer } }
  /** Stops a book export between puzzles or pages. */
  | { type: 'cancel'; protocolVersion: number; id: string };

/**
 * Why an export failed:
 * - `doesnt-fit`: a puzzle doesn't fit its page (the message says what to change).
 * - `guard`: a drawing broke a KDP guard (a renderer bug).
 * - `fonts`: the font files couldn't be fetched (offline?), or a seller's font can't be used.
 * - `blocked`: the book has blocking issues (`issues`).
 * - `engine`: a book's puzzle couldn't be made (`puzzle`).
 * - `filler`: a book's word search kept hiding a word kept out of puzzles (`puzzle`).
 * - `cancelled`: the page cancelled it.
 * - `protocol`: a message had the wrong shape or version.
 * - `internal`: anything else.
 */
export type PdfErrorCode = 'doesnt-fit' | 'guard' | 'fonts' | 'blocked' | 'engine' | 'filler' | 'cancelled' | 'protocol' | 'internal';

/** Worker → page. `ready` is sent once the PDF code has loaded. */
export type PdfEvent =
  | { type: 'ready'; protocolVersion: number }
  | { type: 'done'; protocolVersion: number; id: string; bytes: ArrayBuffer }
  | { type: 'font-read'; protocolVersion: number; id: string; font: SellerFontData }
  | { type: 'progress'; protocolVersion: number; id: string; progress: BookExportProgress }
  | { type: 'book-done'; protocolVersion: number; id: string; bytes: ArrayBuffer; fileName: string; report: PreflightReport }
  | {
      type: 'error';
      protocolVersion: number;
      id: string;
      code: PdfErrorCode;
      message: string;
      /** `blocked`: the issues that stop the book. */
      issues?: BookIssue[];
      /** The book puzzle that failed, with its seed. */
      puzzle?: BookPuzzleRef;
    };
