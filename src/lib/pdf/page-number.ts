import { fontMetrics, type PdfFontId } from './fonts';
import type { Box } from './page';
import { measureText } from './text';

/*
 * Book page numbers (T14 lays them out, T15 draws them): a band at the foot of the
 * content box, never in the margin, so KDP's margins stay clear. In a book with page
 * numbers every page keeps the band (numbered or not), and the puzzles and their fit
 * checks get the box above it (`pageBody`), so pages lay out alike.
 */

export type PageNumberPosition = 'outside' | 'centre';

/** Number text, and the gap between the body and the number's line. Large print: every text item ≥ 16 pt. */
export const PAGE_NUMBER_STYLES = {
  standard: { font: 'geist-regular', size: 9, gap: 9 },
  largePrint: { font: 'atkinson-regular', size: 16, gap: 12 },
} as const satisfies Record<string, { font: PdfFontId; size: number; gap: number }>;

const styleFor = (largePrint: boolean) => (largePrint ? PAGE_NUMBER_STYLES.largePrint : PAGE_NUMBER_STYLES.standard);

/** Height of the footer band, in points. */
export const pageNumberBand = (largePrint: boolean): number => {
  const { size, gap } = styleFor(largePrint);
  return size + gap;
};

/** The content box less the footer band: where a page's content goes. */
export function pageBody(box: Box, largePrint: boolean): Box {
  const band = pageNumberBand(largePrint);
  return { x: box.x, y: box.y + band, width: box.width, height: box.height - band };
}

export interface PageNumberLayout {
  text: string;
  font: PdfFontId;
  size: number;
  /** Left end of the text. */
  x: number;
  baseline: number;
}

/**
 * Where a page's number goes in the band of `box` (its content box): on the outside edge
 * (right on right-hand pages, left on left-hand ones) or centred. The baseline leaves the
 * font's descent above the foot of the box.
 */
export function layoutPageNumber(
  box: Box,
  pageNumber: number,
  { side, position, largePrint }: { side: 'right' | 'left'; position: PageNumberPosition; largePrint: boolean },
): PageNumberLayout {
  const { font, size } = styleFor(largePrint);
  const text = String(pageNumber);
  const metrics = fontMetrics(font);
  const width = measureText(metrics, text, size);
  const x =
    position === 'centre' ? box.x + (box.width - width) / 2 : side === 'right' ? box.x + box.width - width : box.x;
  return { text, font, size, x, baseline: box.y - metrics.descent * size };
}
