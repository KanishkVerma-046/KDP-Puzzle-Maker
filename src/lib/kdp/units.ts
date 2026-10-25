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

/** Formats an inch value for display, e.g. `formatLength(0.27024)` → "0.27 in". */
export function formatLength(
  inches: number,
  { unit = 'in', decimals = DEFAULT_DECIMALS[unit] }: { unit?: LengthUnit; decimals?: number } = {},
): string {
  return `${roundForDisplay(FROM_INCHES[unit](inches), decimals)} ${unit}`;
}
