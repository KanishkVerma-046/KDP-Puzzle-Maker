import { INTERIOR, withUnit } from '@lib/kdp';

/*
 * KDP guards for every drawing call. They throw, always: a line, fill or font size KDP
 * would reject is a bug in the renderer, and failing loudly beats a file the seller
 * uploads and KDP bounces. Nothing is silently thickened or enlarged.
 */

/**
 * The fills and stroke shades the writer may use, as ink coverage (1 = black). All are
 * black or grey at or above KDP's 10% minimum; `light` sits at 15% so printer variation
 * can't push it under. Interiors are black and white: every colour is DeviceGray.
 */
export const SHADES = {
  black: 1,
  dark: 0.6,
  mid: 0.3,
  light: 0.15,
} as const;

export type Shade = (typeof SHADES)[keyof typeof SHADES];

/**
 * Smallest text on a large-print page (the optional credit line excepted). Our rule, not
 * KDP's: KDP's only size rule is the 7 pt minimum; 16 pt is the usual large-print floor.
 */
export const LARGE_PRINT_MIN_FONT_PT = 16;

/**
 * The one exception to it: a large-print book's answer thumbnails, when the book chooses
 * compact answers (`largePrintAnswers: 'compact'`), may set their grid letters and digits
 * down to this. Their labels, and every puzzle page, stay at 16 pt and up.
 */
export const LARGE_PRINT_COMPACT_ANSWER_MIN_FONT_PT = 12;

/**
 * Jumbo print (T21): large print with higher floors, for printables that ask for it
 * (`minLetterPt`, `maxLetterPt`, `minBankPt` on word search pages). Grid letters from 36 to
 * 40 pt (the cell cap rises to allow it, so an 8 × 8 grid fills Letter and A4 at about 40 pt),
 * the word bank at least 18 pt; everything else keeps the large-print rule. Our own standard.
 */
export const JUMBO_PRINT = { minLetterPt: 36, maxLetterPt: 40, minBankPt: 18 } as const;

/** Large-print answer thumbnails: 'compact' (letters and digits from 12 pt) or 'full' (16 pt, fewer to a page). */
export type LargePrintAnswers = 'compact' | 'full';

/** The shade of every answer mark (capsules, filled-in digits, maze paths); puzzle content is black. */
export const ANSWER_SHADE = SHADES.dark;

const ALLOWED_SHADES = new Set<number>(Object.values(SHADES));

export const isAllowedShade = (ink: number): ink is Shade => ALLOWED_SHADES.has(ink);

export class PdfGuardError extends Error {
  override name = 'PdfGuardError';
}

const finite = (value: number, what: string) => {
  if (!Number.isFinite(value)) throw new PdfGuardError(`${what} must be a finite number, got ${value}.`);
};

export function assertLineWidth(width: number): void {
  finite(width, 'Line width');
  if (width < INTERIOR.minLineWidthPt) {
    throw new PdfGuardError(`Line width ${withUnit(width, 'pt')} is under KDP's minimum of ${withUnit(INTERIOR.minLineWidthPt, 'pt')}.`);
  }
}

export function assertFontSize(size: number): void {
  finite(size, 'Font size');
  if (size < INTERIOR.minFontSizePt) {
    throw new PdfGuardError(`Font size ${withUnit(size, 'pt')} is under KDP's minimum of ${withUnit(INTERIOR.minFontSizePt, 'pt')}.`);
  }
}

export function assertShade(ink: number): asserts ink is Shade {
  finite(ink, 'Shade');
  if (ink < INTERIOR.minGrayscaleFill) {
    throw new PdfGuardError(
      `A ${Math.round(ink * 100)}% grey is lighter than KDP's ${INTERIOR.minGrayscaleFill * 100}% minimum.`,
    );
  }
  if (!isAllowedShade(ink)) {
    throw new PdfGuardError(`Shade ${ink} is not one of SHADES (${[...ALLOWED_SHADES].join(', ')}).`);
  }
}
