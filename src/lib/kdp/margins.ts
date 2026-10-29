import type { GutterBand, TrimSize } from './data';
import { EDGE_MARGINS, GUTTER_BANDS, INTERIOR } from './data';
import { assertWholePageCount } from './trims';
import { formatPages, inToPt, withUnit } from './units';

/** Margins in inches, measured from the edge of the PDF page (bleed included). */
export interface Margins {
  readonly top: number;
  readonly bottom: number;
  readonly outside: number;
  readonly inside: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

export type MarginProfile = 'minimum' | 'recommended';

/**
 * What the 'recommended' profile adds to KDP's minimums: room for printer and trim
 * tolerance on the edges, and a wider gutter so puzzles stay clear of the fold.
 */
export const MARGIN_ALLOWANCES = { edge: 0.25, gutter: 0.125 } as const;

/** KDP's gutter band for a page count: the page range and its minimum inside margin. */
export function gutterBand(pageCount: number): GutterBand {
  assertWholePageCount(pageCount);
  const { bands } = GUTTER_BANDS;
  const band = bands.find((b) => pageCount >= b.minPages && pageCount <= b.maxPages);
  if (!band) {
    throw new Error(
      `No KDP gutter for ${formatPages(pageCount)}: KDP gutters cover ${withUnit(`${bands[0].minPages}–${bands.at(-1)!.maxPages}`, 'pages')}.`,
    );
  }
  return band;
}

/** The band after this page count's, where the gutter next grows; null in the last band. */
export function nextGutterBand(pageCount: number): GutterBand | null {
  const { bands } = GUTTER_BANDS;
  return bands[bands.indexOf(gutterBand(pageCount)) + 1] ?? null;
}

/** KDP's minimum inside margin (gutter) for a page count. */
export function gutterFor(pageCount: number): number {
  return gutterBand(pageCount).gutter;
}

/** KDP's minimum top, bottom and outside margin. */
export function outsideMarginFor({ bleed }: { bleed: boolean }): number {
  return bleed ? EDGE_MARGINS.bleed : EDGE_MARGINS.noBleed;
}

/** PDF page size for the interior: the trim, plus bleed on the top, bottom and outside edge. */
export function interiorPageSize(trim: TrimSize, { bleed }: { bleed: boolean }): Size {
  const b = bleed ? INTERIOR.bleed : 0;
  return { width: trim.width + b, height: trim.height + 2 * b };
}

export function marginsFor({
  pageCount,
  bleed,
  profile = 'recommended',
}: {
  pageCount: number;
  bleed: boolean;
  profile?: MarginProfile;
}): Margins {
  const extra = profile === 'recommended' ? MARGIN_ALLOWANCES : { edge: 0, gutter: 0 };
  const edge = outsideMarginFor({ bleed }) + extra.edge;
  return { top: edge, bottom: edge, outside: edge, inside: gutterFor(pageCount) + extra.gutter };
}

/** A rectangle in PDF points, origin at the bottom-left of the page. */
export interface ContentBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Odd pages are right-hand pages (gutter on their left); even pages are left-hand. */
  readonly side: 'right' | 'left';
  readonly margins: Margins;
}

/** The printable rectangle of one interior page, with the gutter on the inside edge. */
export function contentBox({
  trim,
  pageCount,
  pageNumber,
  bleed,
  profile = 'recommended',
}: {
  trim: TrimSize;
  pageCount: number;
  pageNumber: number;
  bleed: boolean;
  profile?: MarginProfile;
}): ContentBox {
  if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > pageCount) {
    throw new Error(`Page number must be a whole number from 1 to ${pageCount}, got ${pageNumber}.`);
  }
  const margins = marginsFor({ pageCount, bleed, profile });
  const page = interiorPageSize(trim, { bleed });
  const side = pageNumber % 2 === 1 ? 'right' : 'left';
  const left = side === 'right' ? margins.inside : margins.outside;
  return {
    x: inToPt(left),
    y: inToPt(margins.bottom),
    width: inToPt(page.width - margins.inside - margins.outside),
    height: inToPt(page.height - margins.top - margins.bottom),
    side,
    margins,
  };
}
