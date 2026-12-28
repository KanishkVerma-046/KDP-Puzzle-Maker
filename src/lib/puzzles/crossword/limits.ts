/*
 * Crossword limits, shared by the engine, the page drawing and the maker (no engine code
 * here, so page bundles can import it).
 */
export const CROSSWORD_LIMITS = { minWords: 3, maxWords: 30, maxList: 500 } as const;
export const MAX_CROSSWORD_LETTERS = 17;
/** The longest side of a grid. */
export const MAX_CROSSWORD_SIDE = 21;
