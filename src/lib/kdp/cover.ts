import type { InkPaperId, TrimSize } from './data';
import { BARCODE, COVER, OWN_BARCODE } from './data';
import { getInkPaper, normalizePageCount } from './trims';
import { formatPages, roundForDisplay } from './units';

/** Spine width in inches. */
export function spineWidth(pageCount: number, paper: InkPaperId): number {
  if (!Number.isInteger(pageCount) || pageCount < 1) {
    throw new Error(`Page count must be a positive whole number, got ${pageCount}.`);
  }
  return pageCount * getInkPaper(paper).spinePerPage;
}

export interface SpineTextRule {
  readonly allowed: boolean;
  readonly minPages: number;
  readonly note: string;
}

export function spineTextAllowed(pageCount: number): SpineTextRule {
  const minPages = COVER.spineTextMinPages;
  return {
    allowed: pageCount >= minPages,
    minPages,
    note:
      `KDP prints spine text from ${formatPages(minPages)}; KDP's Cover Creator needs ` +
      `${COVER.coverCreatorSpineTextMinPages}. Page counts are even, so ${minPages + 1} is the ` +
      'smallest book that can have spine text.',
  };
}

/** A horizontal band of the cover: x from the left edge of the full cover, in inches. */
export interface Span {
  readonly x: number;
  readonly width: number;
}

/** A rectangle in inches from the bottom-left of the full cover (the cover is symmetric top to bottom). */
export interface Rect extends Span {
  readonly y: number;
  readonly height: number;
}

export interface CoverLayout {
  /** The normalized (even) page count the cover was sized for. */
  readonly pageCount: number;
  readonly width: number;
  readonly height: number;
  readonly bleed: number;
  readonly spineWidth: number;
  /** Trim panels, without bleed. */
  readonly back: Span;
  readonly spine: Span;
  readonly front: Span;
  readonly safeZones: {
    readonly back: Rect;
    readonly front: Rect;
    /** null when spine text isn't allowed or the spine is too thin for its clearance. */
    readonly spine: Rect | null;
  };
  readonly spineText: SpineTextRule & { readonly clearance: number };
  /** Binding variance either side of each fold line. */
  readonly foldVariance: number;
  /** The box KDP prints its barcode in. KDP gives its size and corner, not its exact position. */
  readonly barcode: {
    readonly width: number;
    readonly height: number;
    readonly panel: typeof BARCODE.panel;
    readonly corner: typeof BARCODE.corner;
  };
}

/**
 * Full-wrap paperback cover: bleed + back + spine + front + bleed, by bleed + trim height
 * + bleed. Front and back safe zones sit 0.125" inside every trim and fold line (this
 * also covers the 0.0625" fold variance); the spine safe zone keeps KDP's 0.0625" spine
 * text clearance at the sides and the 0.125" text inset at top and bottom.
 */
export function coverSize({
  trim,
  pageCount,
  paper,
}: {
  trim: TrimSize;
  pageCount: number;
  paper: InkPaperId;
}): CoverLayout {
  const pages = normalizePageCount(pageCount, trim, paper).pageCount;
  const { bleed, textSafeInset: inset, spineTextClearance: clearance } = COVER;
  const spine = spineWidth(pages, paper);
  const back: Span = { x: bleed, width: trim.width };
  const spineSpan: Span = { x: bleed + trim.width, width: spine };
  const front: Span = { x: bleed + trim.width + spine, width: trim.width };
  const y = bleed + inset;
  const height = trim.height - 2 * inset;
  const panelSafe = (span: Span): Rect => ({ x: span.x + inset, width: span.width - 2 * inset, y, height });
  const spineText = spineTextAllowed(pages);
  const spineSafeWidth = spine - 2 * clearance;
  return {
    pageCount: pages,
    width: 2 * bleed + 2 * trim.width + spine,
    height: trim.height + 2 * bleed,
    bleed,
    spineWidth: spine,
    back,
    spine: spineSpan,
    front,
    safeZones: {
      back: panelSafe(back),
      front: panelSafe(front),
      spine:
        spineText.allowed && spineSafeWidth > 0
          ? { x: spineSpan.x + clearance, width: spineSafeWidth, y, height }
          : null,
    },
    spineText: { ...spineText, clearance },
    foldVariance: COVER.foldVariance,
    barcode: { width: BARCODE.width, height: BARCODE.height, panel: BARCODE.panel, corner: BARCODE.corner },
  };
}

/**
 * Where we draw the barcode box: in the lower right of the back cover, as far from the spine
 * and the bottom trim as KDP requires of a barcode you add yourself. KDP doesn't say where it
 * prints its own, so this is a guide. Inches from the bottom-left of the full cover.
 */
export function barcodeBox({ bleed, back, barcode }: CoverLayout): Rect {
  const { width, height } = barcode;
  return { x: back.x + back.width - OWN_BARCODE.minInset - width, y: bleed + OWN_BARCODE.minInset, width, height };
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
