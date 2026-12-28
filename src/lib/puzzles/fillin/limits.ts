/*
 * Number fill-in sizes, shared by the engine, the page drawing and the maker (no engine code
 * here, so page bundles can import it). The counts are what the fit checks plan for, so they
 * are part of the output: the engine never makes a puzzle outside them.
 */

export const FILLIN_SIZES = [9, 11, 13, 15, 17] as const;
export type FillinSize = (typeof FILLIN_SIZES)[number];

export const FILLIN_MIN_LENGTH = 3;

export interface FillinSpec {
  /** The longest number: the grid's starting place, since only one number is this long. */
  maxLength: number;
  minNumbers: number;
  maxNumbers: number;
}

export const FILLIN_SPECS: Record<FillinSize, FillinSpec> = {
  9: { maxLength: 6, minNumbers: 10, maxNumbers: 16 },
  11: { maxLength: 7, minNumbers: 16, maxNumbers: 24 },
  13: { maxLength: 8, minNumbers: 22, maxNumbers: 32 },
  15: { maxLength: 9, minNumbers: 28, maxNumbers: 40 },
  17: { maxLength: 10, minNumbers: 34, maxNumbers: 48 },
};

export const isFillinSize = (n: number): n is FillinSize => (FILLIN_SIZES as readonly number[]).includes(n);
