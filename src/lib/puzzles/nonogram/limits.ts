export const NONOGRAM_SIZES = [10, 15, 20] as const;
export type NonogramSize = (typeof NONOGRAM_SIZES)[number];
export const isNonogramSize = (value: number): value is NonogramSize => (NONOGRAM_SIZES as readonly number[]).includes(value);

export const NONOGRAM_SOURCES = ['pictures', 'random'] as const;
export type NonogramSource = (typeof NONOGRAM_SOURCES)[number];
export const isNonogramSource = (value: string): value is NonogramSource => (NONOGRAM_SOURCES as readonly string[]).includes(value);

/** The most numbers beside a row or above a column: the room a page plans for. */
export const NONOGRAM_MAX_RUNS: Record<NonogramSize, number> = { 10: 4, 15: 6, 20: 7 };
