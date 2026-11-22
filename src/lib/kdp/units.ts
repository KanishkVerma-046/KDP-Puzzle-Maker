// Inches are canonical. Conversions keep full precision; round only for display.
export const POINTS_PER_INCH = 72;
export const MM_PER_INCH = 25.4;

export const inToPt = (inches: number): number => inches * POINTS_PER_INCH;
export const ptToIn = (points: number): number => points / POINTS_PER_INCH;
export const inToMm = (inches: number): number => inches * MM_PER_INCH;
export const mmToIn = (mm: number): number => mm / MM_PER_INCH;

export type LengthUnit = 'in' | 'mm' | 'pt';

const DEFAULT_DECIMALS: Record<LengthUnit, number> = { in: 3, mm: 2, pt: 2 };
const FROM_INCHES: Record<LengthUnit, (inches: number) => number> = { in: (v) => v, mm: inToMm, pt: inToPt };

/** Rounds for display. Exponent notation rounds the decimal digits, not the binary value (1.0005 → 1.001). */
export function roundForDisplay(value: number, decimals: number): number {
  return Number(`${Math.round(Number(`${value}e${decimals}`))}e-${decimals}`);
}

/** Decimals for spine and cover lengths in inches, wherever they're shown: calculators, builder, cover template. */
export const COVER_INCH_DECIMALS = 4;

/** Formats an inch value for display, e.g. `formatLength(0.27024)` → "0.27 in" (no-break space). */
export function formatLength(
  inches: number,
  { unit = 'in', decimals = DEFAULT_DECIMALS[unit] }: { unit?: LengthUnit; decimals?: number } = {},
): string {
  return withUnit(roundForDisplay(FROM_INCHES[unit](inches), decimals), unit);
}

/** A spine or cover length as the calculators and the cover template show it: "0.1847 in". */
export const formatCoverInches = (inches: number): string => formatLength(inches, { decimals: COVER_INCH_DECIMALS });

/** A full-wrap cover size: "17.4347 × 11.25 in". */
export const formatCoverSize = (width: number, height: number): string =>
  formatDimensions(roundForDisplay(width, COVER_INCH_DECIMALS), roundForDisplay(height, COVER_INCH_DECIMALS), 'in');

/*
 * Every value shown with a unit ("0.4 in", "120 pages", "6 × 9 in", "16 pt") joins the
 * number to its unit with a no-break space, so a line never ends on a bare number. Tools
 * use these helpers; guide prose goes through nbspUnits (the unitSpaces Markdown plugin
 * and FAQ answers).
 */

/** No-break space (U+00A0). */
export const NBSP = '\u00A0';

/** "0.4 in", "16 pt": a value and its unit joined by a no-break space. */
export const withUnit = (value: number | string, unit: string): string => `${value}${NBSP}${unit}`;

/** "120 pages", "1 page". */
export const formatPages = (count: number): string => withUnit(count, count === 1 ? 'page' : 'pages');

/** "6 × 9 in": a size that can break only after the ×. */
export const formatDimensions = (width: number | string, height: number | string, unit: string): string =>
  `${width}${NBSP}× ${withUnit(height, unit)}`;

/** "a 6 × 9 in", "an 8.5 × 11 in", "an A4": the article a size or label is read with (eight, eleven, eighteen, a vowel). */
export const withArticle = (text: string): string => `${/^(8|11(?!\d)|18(?!\d)|[AEIOU])/.test(text) ? 'an' : 'a'} ${text}`;

const UNIT = String.raw`(?:in|mm|pt|px|pages?|MB|KB|DPI)(?![\w-])`;
const VALUE_UNIT = new RegExp(String.raw`(\d) (${UNIT})`, 'g');
const VALUE_TIMES = new RegExp(String.raw`(\d) ×(?= [\d.]+[ \u00A0]${UNIT})`, 'g');
const LEADING_UNIT = new RegExp(String.raw`^ (×(?= )|${UNIT})`);

/**
 * Typed prose with no-break spaces between values and units and before the × of a size
 * with a unit ("6 × 9 in"; a "15 × 15" grid has no unit and is left alone).
 * `afterValue`: the text follows a value rendered elsewhere (an MDX `{expression}`), so
 * a unit or × at its very start joins that value too.
 */
export function nbspUnits(text: string, { afterValue = false }: { afterValue?: boolean } = {}): string {
  const joined = text.replace(VALUE_UNIT, `$1${NBSP}$2`).replace(VALUE_TIMES, `$1${NBSP}×`);
  return afterValue ? joined.replace(LEADING_UNIT, `${NBSP}$1`) : joined;
}
