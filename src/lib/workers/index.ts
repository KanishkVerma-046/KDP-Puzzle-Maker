// Puzzle generation for the app: run every job through createPuzzleClient().
export { createPuzzleClient, PuzzleJobError } from './client';
export type { JobResult, PuzzleClient, PuzzleClientOptions, RunCallbacks, WorkerLike } from './client';
export { JOB_KINDS, PROTOCOL_VERSION, PUZZLE_KINDS } from './protocol';
export type {
  ErrorCode,
  Job,
  JobItem,
  OnItemError,
  PuzzleItem,
  PuzzleItemError,
  JobKind,
  PuzzleKind,
  PuzzleOptionsByKind,
  PuzzleResultByKind,
} from './protocol';
// PDF export for the app: one PDF worker per page, prefetched on first interaction; books
// (exportBook) are generated and drawn there too.
export { createPdfClient, PdfExportError } from './pdf-client';
export type { BookExport, BookExportOptions, PdfClient, PdfClientOptions, PdfStatus, PdfWorkerLike } from './pdf-client';
export type { PdfErrorCode, PrintableRequest } from './pdf-protocol';
