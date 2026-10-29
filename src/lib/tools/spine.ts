import {
  COVER,
  formatPages,
  getTrim,
  inkPaperPhrase,
  PAPERBACK_TRIMS,
  spineTextAllowed,
  spineWidth,
  withUnit,
  type InkPaperId,
  type PageLimits,
} from '@lib/kdp';
import {
  BOOK_DEFAULTS,
  bookSearch,
  checkBook,
  formatWidth,
  otherUnit,
  parseBookSearch,
  type BookSettings,
  type Units,
} from './book';

/*
 * Spine width calculator: results, summary and the build-time table as pure functions.
 * URL state, validation and formatting are shared with the cover calculator (./book).
 * The island (src/components/tools/spine) only wires these to signals and the DOM.
 */

export { formatWidth, type Units };
export type SpineSettings = BookSettings;
export const SPINE_DEFAULTS = BOOK_DEFAULTS;
export const parseSpineSearch = parseBookSearch;

/** Query string for the settings: `?pages=120&paper=white&trim=6x9`, plus `&units=mm` when not inches. */
export const spineSearch = (settings: SpineSettings): string => bookSearch(settings);

export interface SpineResult {
  /** The page count as entered. */
  pages: number;
  /** Rounded up to even, as KDP prints it. */
  printedPages: number;
  addedBlankPages: number;
  /** Spine width in inches. */
  width: number;
  limits: PageLimits;
  spineText: {
    allowed: boolean;
    minPages: number;
    coverCreatorMinPages: number;
    clearance: number;
    /** Width left for spine text after the clearance on each side; null when not allowed. */
    usableWidth: number | null;
  };
}

export type SpineOutcome =
  | { ok: true; result: SpineResult }
  | { ok: false; field: 'pages' | 'paper'; message: string };

export function calculateSpine(settings: SpineSettings): SpineOutcome {
  const book = checkBook(settings);
  if (!book.ok) return book;
  const { pages, printedPages, addedBlankPages, limits } = book;
  const width = spineWidth(printedPages, settings.paper);
  const rule = spineTextAllowed(printedPages);
  return {
    ok: true,
    result: {
      pages,
      printedPages,
      addedBlankPages,
      width,
      limits,
      spineText: {
        allowed: rule.allowed,
        minPages: rule.minPages,
        coverCreatorMinPages: COVER.coverCreatorSpineTextMinPages,
        clearance: COVER.spineTextClearance,
        usableWidth: rule.allowed ? width - 2 * COVER.spineTextClearance : null,
      },
    },
  };
}

/** Width in pixels at KDP's minimum cover resolution (300 DPI), for cover design apps. */
export function spinePixels(inches: number): number {
  return Math.round(inches * COVER.minImageDpi);
}

/** Plain-text summary for "Copy result". `pageUrl` is the calculator's absolute URL without a query. */
export function spineSummary(result: SpineResult, settings: SpineSettings, pageUrl: string): string {
  const { width, spineText } = result;
  const units = settings.units;
  const pages =
    result.addedBlankPages > 0 ? `${formatPages(result.pages)} (printed as ${result.printedPages})` : formatPages(result.pages);
  const text =
    spineText.usableWidth !== null
      ? `allowed, ${formatWidth(spineText.usableWidth, units)} wide after the ${formatWidth(spineText.clearance, units)} clearance on each side`
      : `not allowed below ${formatPages(spineText.minPages)}`;
  return [
    `Spine width: ${formatWidth(width, units)} (${formatWidth(width, otherUnit(units))}, ${withUnit(spinePixels(width), 'px')} at ${withUnit(COVER.minImageDpi, 'DPI')})`,
    `Book: ${pages}, ${getTrim(settings.trim).label}, ${inkPaperPhrase(settings.paper)}`,
    `Spine text: ${text}`,
    `${pageUrl}${spineSearch(settings)}`,
  ].join('\n');
}

/** Short text for the polite live region. */
export function spineAnnouncement(outcome: SpineOutcome, units: Units): string {
  if (!outcome.ok) return outcome.message;
  const { result } = outcome;
  const forPages = result.addedBlankPages > 0 ? ` for ${formatPages(result.printedPages)}` : '';
  const text = result.spineText.allowed ? 'Spine text allowed.' : 'Spine text not allowed.';
  return `Spine width ${formatWidth(result.width, units)}${forPages}. ${text}`;
}

export interface SpineTableRow {
  pages: number;
  white: number;
  /** null above the highest cream page count KDP allows. */
  cream: number | null;
  spineText: boolean;
}

/** Round page counts in the build-time table, between the KDP minimum and maximum. */
const TABLE_PAGE_COUNTS = [50, 100, 120, 150, 200, 250, 300, 350, 400, 500, 600, 700];

/**
 * Rows for the build-time spine table (white and cream paper): the KDP minimum, the
 * counts either side of the spine text minimum, round counts, and the highest cream
 * and white maximums over all trims.
 */
export function spineTableRows(): SpineTableRow[] {
  const limitsFor = (paper: InkPaperId) => PAPERBACK_TRIMS.trims.map((t) => t.pageLimits[paper]!);
  const white = limitsFor('black-white');
  const creamMax = Math.max(...limitsFor('black-cream').map((l) => l.max));
  const min = Math.min(...white.map((l) => l.min));
  const max = Math.max(...white.map((l) => l.max));
  const even = (n: number) => n + (n % 2);
  const counts = new Set(
    [min, COVER.spineTextMinPages - 1, COVER.spineTextMinPages + 1, ...TABLE_PAGE_COUNTS, creamMax, max]
      .map(even)
      .filter((n) => n >= min && n <= max),
  );
  return [...counts]
    .sort((a, b) => a - b)
    .map((pages) => ({
      pages,
      white: spineWidth(pages, 'black-white'),
      cream: pages <= creamMax ? spineWidth(pages, 'black-cream') : null,
      spineText: spineTextAllowed(pages).allowed,
    }));
}
