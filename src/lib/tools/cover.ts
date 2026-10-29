import {
  COVER,
  coverSize,
  formatDimensions,
  formatPages,
  getTrim,
  inkPaperPhrase,
  roundForDisplay,
  withUnit,
  type CoverLayout,
  type PageLimits,
  type Rect,
  type TrimSize,
} from '@lib/kdp';
import { bookSearch, checkBook, formatWidth, otherUnit, type BookParam, type BookSettings, type Units } from './book';

/*
 * Cover size calculator: results, summary and the build-time table as pure functions.
 * URL state, validation and formatting are shared with the spine calculator (./book).
 * The islands (src/components/tools/cover) only wire these to signals and the DOM.
 */

const COVER_PARAMS: readonly BookParam[] = ['trim', 'pages', 'paper'];

/** Query string for the settings: `?trim=6x9&pages=120&paper=white`, plus `&units=mm` when not inches. */
export const coverSearch = (settings: BookSettings): string => bookSearch(settings, COVER_PARAMS);

export interface CoverResult {
  /** The page count as entered. */
  pages: number;
  /** Rounded up to even, as KDP prints it. */
  printedPages: number;
  addedBlankPages: number;
  limits: PageLimits;
  trim: TrimSize;
  /** coverSize() for the printed page count, in inches. */
  layout: CoverLayout;
  /** Full cover at KDP's minimum resolution, rounded up to whole pixels. */
  pixels: { width: number; height: number };
  /** Width left for spine text after the clearance on each side; null when spine text isn't allowed. */
  spineTextWidth: number | null;
}

export type CoverOutcome = { ok: true; result: CoverResult } | { ok: false; field: 'pages' | 'paper'; message: string };

export function calculateCover(settings: BookSettings): CoverOutcome {
  const book = checkBook(settings);
  if (!book.ok) return book;
  const { pages, printedPages, addedBlankPages, limits } = book;
  const trim = getTrim(settings.trim);
  const layout = coverSize({ trim, pageCount: printedPages, paper: settings.paper });
  return {
    ok: true,
    result: {
      pages,
      printedPages,
      addedBlankPages,
      limits,
      trim,
      layout,
      pixels: { width: coverPixels(layout.width), height: coverPixels(layout.height) },
      spineTextWidth: layout.safeZones.spine?.width ?? null,
    },
  };
}

/**
 * Inches to pixels at KDP's minimum cover resolution (300 DPI), rounded up: design apps
 * take whole pixels, and rounding down would leave the canvas a fraction short of the
 * cover. Rounding to 6 decimals first stops floating-point noise (90.00000000000001)
 * from adding a pixel.
 */
export function coverPixels(inches: number): number {
  return Math.ceil(roundForDisplay(inches * COVER.minImageDpi, 6));
}

/**
 * Where the diagram draws KDP's barcode box: in the lower right of the back cover, at the
 * corner of its safe zone. KDP gives the box's size and corner but not its exact offset,
 * so this is a guide, not a measurement. Inches from the bottom-left of the full cover.
 */
export function barcodeGuide(layout: CoverLayout): Rect {
  const safe = layout.safeZones.back;
  const { width, height } = layout.barcode;
  return { x: safe.x + safe.width - width, y: safe.y, width, height };
}

/** "12.5202 × 9.25 in", breaking only after the ×. */
export function formatSize(width: number, height: number, units: Units): string {
  const unitless = (inches: number) => formatWidth(inches, units).replace(/\s\w+$/, '');
  return formatDimensions(unitless(width), unitless(height), units);
}

/** Plain-text summary for "Copy result". `pageUrl` is the calculator's absolute URL without a query. */
export function coverSummary(result: CoverResult, settings: BookSettings, pageUrl: string): string {
  const { layout, trim, pixels } = result;
  const units = settings.units;
  const pages =
    result.addedBlankPages > 0 ? `${formatPages(result.pages)} (printed as ${result.printedPages})` : formatPages(result.pages);
  const text =
    result.spineTextWidth !== null
      ? `allowed, ${formatWidth(result.spineTextWidth, units)} wide after the ${formatWidth(layout.spineText.clearance, units)} clearance on each side`
      : `not allowed below ${formatPages(layout.spineText.minPages)}`;
  return [
    `Full cover: ${formatSize(layout.width, layout.height, units)} (${formatSize(layout.width, layout.height, otherUnit(units))}), ${formatDimensions(pixels.width, pixels.height, 'px')} at ${withUnit(COVER.minImageDpi, 'DPI')}`,
    `Back and front cover: ${formatSize(trim.width, trim.height, units)} each. Spine: ${formatSize(layout.spineWidth, trim.height, units)}. Bleed: ${formatWidth(layout.bleed, units)} on each outside edge`,
    `Spine text: ${text}`,
    `Barcode: KDP adds a ${formatSize(layout.barcode.width, layout.barcode.height, units)} box in the lower right of the back cover`,
    `Book: ${pages}, ${trim.label}, ${inkPaperPhrase(settings.paper)}`,
    `${pageUrl}${coverSearch(settings)}`,
  ].join('\n');
}

/** Short text for the polite live region. */
export function coverAnnouncement(outcome: CoverOutcome, units: Units): string {
  if (!outcome.ok) return outcome.message;
  const { layout, addedBlankPages, printedPages } = outcome.result;
  const forPages = addedBlankPages > 0 ? ` for ${formatPages(printedPages)}` : '';
  const text = layout.spineText.allowed ? 'Spine text allowed.' : 'Spine text not allowed.';
  return `Cover ${formatSize(layout.width, layout.height, units)}, spine ${formatWidth(layout.spineWidth, units)}${forPages}. ${text}`;
}

/** The common puzzle book trims in the build-time table. */
export const TABLE_TRIMS = ['8.5x11', '8x10', '6x9', '5x8'];
const TABLE_PAGE_COUNTS = [50, 100, 150, 200];

export interface CoverTableRow {
  trim: TrimSize;
  pages: number;
  /** Full cover width in inches, black ink on white and on cream paper. */
  white: number;
  cream: number;
  /** Full cover height in inches (the same for every paper). */
  height: number;
}

/** Rows for the build-time cover size table: each common puzzle trim at a few page counts. */
export function coverTableRows(): CoverTableRow[] {
  return TABLE_TRIMS.flatMap((id) => {
    const trim = getTrim(id);
    return TABLE_PAGE_COUNTS.map((pages) => {
      const white = coverSize({ trim, pageCount: pages, paper: 'black-white' });
      return {
        trim,
        pages,
        white: white.width,
        cream: coverSize({ trim, pageCount: pages, paper: 'black-cream' }).width,
        height: white.height,
      };
    });
  });
}
