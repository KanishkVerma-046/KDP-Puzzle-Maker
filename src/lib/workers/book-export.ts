/**
 * The whole book export in one place, for the PDF worker (and its main-thread fallback):
 * validate the spec, lay it out, plan the puzzles, make them with runJob, then draw and
 * save the PDF. One worker holds everything, so 300 results never cross between workers
 * and one flag cancels the lot. No Worker or DOM APIs: it runs in Vitest too.
 */
import { crosswordKey } from '@lib/book/crossword';
import { bookFileName, exportProgress, exportWeights, type BookExportPhase, type BookExportProgress } from '@lib/book/export';
import { planJobs } from '@lib/book/jobs';
import { layoutBook, puzzleLabel, sectionName, type BookIssue } from '@lib/book/layout';
import { preflightBook, type PreflightReport } from '@lib/book/preflight';
import { bookFonts, puzzleOfError, renderBook, resultsByLabel, type BookPuzzleRef } from '@lib/book/render';
import type { WordLists } from '@lib/book/sections';
import { PdfFitError, PdfGuardError, type FontBytes, type PdfFontId } from '@lib/pdf';
import { readSellerFont } from '@lib/pdf/read-font';
import type { PuzzleItem } from './protocol';
import { runJob } from './run-job';

/** What the page sends: the spec as JSON, the words of the theme lists it uses, and an optional fixed date. */
export interface BookExportJob {
  spec: unknown;
  wordLists: WordLists;
  /** ISO date for the PDF's creation date and the copyright {year}; default now. Fix it for identical bytes. */
  creationDate?: string;
  /** The seller's font file (R14), for a spec that names one. */
  font?: { fileName: string; bytes: ArrayBuffer };
}

export interface BookExportResult {
  bytes: Uint8Array;
  fileName: string;
  report: PreflightReport;
}

/**
 * - `blocked`: the layout has blocking issues (`issues`, in plain English).
 * - `engine`: a puzzle couldn't be made (`puzzle` says which, with its seed).
 * - `filler`: a word search's filler kept spelling a word kept out of puzzles (`puzzle`:
 *   its printed label, "Puzzle 24", and its section).
 * - `doesnt-fit`, `guard`: drawing a puzzle failed (`puzzle` when one was being drawn).
 * - `fonts`: the font files couldn't be fetched.
 * - `cancelled`: stopped by the page.
 * - `internal`: anything else.
 */
export type BookExportErrorCode = 'blocked' | 'engine' | 'filler' | 'doesnt-fit' | 'guard' | 'fonts' | 'cancelled' | 'internal';

export class BookExportError extends Error {
  override name = 'BookExportError';

  constructor(
    readonly code: BookExportErrorCode,
    message: string,
    readonly details: { issues?: BookIssue[]; puzzle?: BookPuzzleRef } = {},
  ) {
    super(message);
  }
}

export interface BookExportOptions {
  loadFonts: (ids: readonly PdfFontId[]) => Promise<FontBytes>;
  onProgress?: (progress: BookExportProgress) => void;
  /** Checked between puzzles and between pages. */
  isCancelled?: () => boolean;
  /** Awaited between puzzles and pages, so a cancel message can arrive. */
  pause?: () => Promise<void>;
  /** Clock in ms for throttling. Default performance.now. */
  now?: () => number;
  /** Minimum ms between progress reports; each phase's first and last always go. Default 50. */
  progressIntervalMs?: number;
}

const cancelled = () => new BookExportError('cancelled', 'The book export was cancelled.');
const text = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Makes a book's interior PDF from its spec, reporting progress; throws BookExportError. */
export async function exportBookBytes(
  job: BookExportJob,
  { loadFonts, onProgress, isCancelled = () => false, pause, now = () => performance.now(), progressIntervalMs = 50 }: BookExportOptions,
): Promise<BookExportResult> {
  const creationDate = job.creationDate ? new Date(job.creationDate) : new Date();
  const own = job.font && new Uint8Array(job.font.bytes);
  const face = own
    ? await readSellerFont(own, job.font!.fileName).catch((error: unknown) => {
        throw new BookExportError('fonts', text(error));
      })
    : null;
  const context = { wordLists: job.wordLists, year: creationDate.getUTCFullYear(), ...(face && { face: face.id }) };
  const checked = (made: ReturnType<typeof layoutBook>) => {
    const report = preflightBook(made);
    if (report.ok) return report;
    const issues = report.issues.blocking;
    throw new BookExportError('blocked', `This book can’t be made yet: ${issues.map((i) => i.message).join(' ')}`, { issues });
  };
  let layout = layoutBook(job.spec as never, context);
  let report = checked(layout);
  const plan = planJobs(layout, { wordLists: job.wordLists });
  if (!plan.ok) throw new BookExportError('blocked', `This book can’t be made yet: ${plan.issues.map((i) => i.message).join(' ')}`, { issues: plan.issues });

  // The fonts download while the puzzles are made.
  const fonts = loadFonts(bookFonts(layout.spec)).catch((error: unknown) => {
    throw new BookExportError('fonts', `The PDF fonts couldn’t be loaded: ${text(error)}`);
  });
  fonts.catch(() => {});

  const weights = exportWeights(plan.items, layout.pages.length);
  let last = { phase: '' as BookExportPhase | '', at: -Infinity };
  const progress = (phase: BookExportPhase, done: number, total: number) => {
    const t = now();
    if (phase !== last.phase || done === total || t - last.at >= progressIntervalMs) {
      last = { phase, at: t };
      onProgress?.(exportProgress(phase, done, total, weights));
    }
  };

  // 1. Puzzles.
  const items: PuzzleItem[] = [];
  let failure = null as BookExportError | null;
  const sectionOf = (index: number) => plan.sections.find((section) => index >= section.first && index < section.first + section.count)!;
  /** "Section 2 (Sudoku), puzzle 17": an item by its section and place, as generated. */
  const shown = (index: number) => {
    const s = sectionOf(index);
    return `${sectionName(layout.spec, s.section)}, puzzle ${index - s.first + 1}`;
  };
  /** A word search's printed label ("Puzzle 24"; word search sections keep the generated order) and section. */
  const printed = (index: number) => {
    const s = sectionOf(index);
    return { shown: puzzleLabel(layout.spec, s.section, index - s.first), section: sectionName(layout.spec, s.section) };
  };
  await runJob(
    { jobId: 'book', bookSeed: plan.bookSeed, items: plan.items, onItemError: 'abort' },
    (event) => {
      if (event.type === 'progress') progress('puzzles', event.done, event.total);
      else if (event.type === 'item') items.push(event);
      else if (event.type === 'item-error') {
        const ref = { label: event.label, seed: event.seed };
        failure = event.code === 'filler'
          ? new BookExportError('filler', event.message, { puzzle: { ...ref, ...printed(event.index) } })
          : new BookExportError('engine', event.message, { puzzle: { ...ref, shown: shown(event.index) } });
      }
      else if (event.type === 'cancelled') failure = cancelled();
      else if (event.type === 'fatal') failure ??= new BookExportError('internal', event.message);
    },
    isCancelled,
    { ...(pause && { pause }), now, progressIntervalMs: 0 },
  );
  if (failure) throw failure;

  // A crossword's page is laid out from its grid: the book is checked again with them made.
  if (items.some((item) => item.kind === 'crossword')) {
    const made = new Map(items.flatMap((item, i) => (item.kind === 'crossword' ? [[crosswordKey(plan.bookSeed, plan.items[i]!), item.result] as const] : [])));
    layout = layoutBook(job.spec as never, { ...context, crosswords: (key) => made.get(key) });
    report = checked(layout);
  }

  // 2. Pages, then saving. Easiest-first sections are put in order by renderBook (bookOrder).
  let bytes: Uint8Array;
  try {
    bytes = await renderBook(layout, resultsByLabel(items), {
      fonts: { ...(await fonts), ...(layout.face && { [layout.face]: own }) },
      creationDate,
      onPage: async (done, total) => {
        progress('pages', done, total);
        await pause?.();
        if (isCancelled()) throw cancelled();
      },
    });
  } catch (error) {
    if (error instanceof BookExportError) throw error;
    const puzzle = puzzleOfError(error);
    const details = puzzle ? { puzzle } : {};
    if (error instanceof PdfGuardError) throw new BookExportError('guard', text(error), details);
    if (error instanceof PdfFitError) throw new BookExportError('doesnt-fit', text(error), details);
    throw new BookExportError('internal', text(error), details);
  }
  onProgress?.({ ...exportProgress('pages', layout.pages.length, layout.pages.length, weights), fraction: 1 });
  return { bytes, fileName: bookFileName(layout.spec), report };
}
