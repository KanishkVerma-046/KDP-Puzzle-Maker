export interface NormalizedWord {
  /** Uppercase A–Z only, as it goes in the grid. */
  word: string;
  /** As given, trimmed. */
  display: string;
  /** True when accents or special letters were folded to A–Z (Café → CAFE). */
  folded: boolean;
}

/** Characters dropped from the grid form: whitespace, hyphens/dashes, apostrophes. */
const IGNORED = /[\s\-‐‑–'‘’ʼ]/g;

/** Combining marks, left over after NFD splits é into e + ´. */
const COMBINING_MARKS = /\p{M}/gu;

/** Letters NFD does not split into a base letter plus marks. */
const SPECIAL_LETTERS: Readonly<Record<string, string>> = {
  ß: 'ss',
  ẞ: 'SS',
  Æ: 'AE',
  æ: 'ae',
  Œ: 'OE',
  œ: 'oe',
  Ø: 'O',
  ø: 'o',
  Ł: 'L',
  ł: 'l',
};
const SPECIAL = new RegExp(`[${Object.keys(SPECIAL_LETTERS).join('')}]`, 'g');

export const MIN_WORD_LENGTH = 3;

export const reverse = (s: string): string => [...s].reverse().join('');

/** Folds accented Latin letters to A–Z: NFD, drop combining marks, then ß→SS, Æ→AE etc. */
export function foldAccents(s: string): string {
  return s
    .normalize('NFD')
    .replace(COMBINING_MARKS, '')
    .replace(SPECIAL, (ch) => SPECIAL_LETTERS[ch]);
}

/**
 * Turns a display form into its grid form: strips spaces, hyphens and apostrophes,
 * folds accents (Café → CAFE, Straße → STRASSE) and uppercases. Throws, naming the
 * word, if it is empty, still has anything but A–Z left (digits, symbols, other
 * scripts), or has fewer than 3 letters.
 */
export function normalizeWord(input: string): NormalizedWord {
  const display = input.trim();
  const stripped = display.replace(IGNORED, '');
  if (stripped === '') throw new Error('The word list contains an empty word.');
  const folded = foldAccents(stripped);
  // The u flag keeps an emoji whole in the message.
  const bad = folded.match(/[^A-Za-z]/u);
  if (bad) {
    throw new Error(
      `Word "${display}" contains "${bad[0]}". Only the letters A–Z are allowed ` +
        '(accents are removed; spaces, hyphens and apostrophes are ignored).',
    );
  }
  if (folded.length < MIN_WORD_LENGTH) {
    throw new Error(`Word "${display}" is too short: words need at least ${MIN_WORD_LENGTH} letters.`);
  }
  return { word: folded.toUpperCase(), display, folded: folded !== stripped };
}

/**
 * Normalizes a word list (keeping its order), rejects duplicates, and warns about
 * folded words (so the seller knows Café is hidden as CAFE) and words that make "find
 * each word once" ambiguous: a word inside another (forwards or backwards) and
 * palindromes.
 */
export function normalizeWords(inputs: readonly string[]): {
  words: NormalizedWord[];
  warnings: string[];
} {
  if (inputs.length === 0) throw new Error('Add at least one word.');
  const words = inputs.map(normalizeWord);

  const seen = new Map<string, string>();
  for (const { word, display } of words) {
    const first = seen.get(word);
    if (first !== undefined) {
      throw new Error(
        `Words "${first}" and "${display}" are the same once accents, spaces, hyphens ` +
          `and apostrophes are removed (${word}). Remove one of them.`,
      );
    }
    seen.set(word, display);
  }

  const warnings: string[] = [];
  for (const { word, display, folded } of words) {
    if (folded) warnings.push(`"${display}" is placed in the grid as ${word} (accents removed).`);
  }
  for (const inner of words) {
    for (const outer of words) {
      if (inner === outer) continue;
      if (outer.word.includes(inner.word)) {
        warnings.push(
          `"${inner.display}" is contained in "${outer.display}", so solvers may find it twice.`,
        );
      } else if (outer.word.includes(reverse(inner.word))) {
        warnings.push(
          `"${inner.display}" appears backwards in "${outer.display}", so solvers may find it twice.`,
        );
      }
    }
  }
  for (const { word, display } of words) {
    if (word === reverse(word)) {
      warnings.push(`"${display}" reads the same backwards, so it can be found in two directions.`);
    }
  }
  return { words, warnings };
}
