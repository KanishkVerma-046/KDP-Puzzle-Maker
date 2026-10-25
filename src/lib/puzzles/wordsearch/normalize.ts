export interface NormalizedWord {
  /** Uppercase A–Z only, as it goes in the grid. */
  word: string;
  /** As given, trimmed. */
  display: string;
}

/** Characters dropped from the grid form: whitespace, hyphens/dashes, apostrophes. */
const IGNORED = /[\s\-‐‑–'‘’ʼ]/g;

export const MIN_WORD_LENGTH = 3;

export const reverse = (s: string): string => [...s].reverse().join('');

/**
 * Turns a display form into its grid form: strips spaces, hyphens and apostrophes and
 * uppercases. Throws, naming the word, if it is empty, has anything but A–Z left, or
 * has fewer than 3 letters.
 */
export function normalizeWord(input: string): NormalizedWord {
  const display = input.trim();
  const stripped = display.replace(IGNORED, '');
  if (stripped === '') throw new Error('The word list contains an empty word.');
  const bad = stripped.match(/[^A-Za-z]/);
  if (bad) {
    throw new Error(
      `Word "${display}" contains "${bad[0]}". Only the letters A–Z are allowed ` +
        '(spaces, hyphens and apostrophes are ignored).',
    );
  }
  if (stripped.length < MIN_WORD_LENGTH) {
    throw new Error(`Word "${display}" is too short: words need at least ${MIN_WORD_LENGTH} letters.`);
  }
  return { word: stripped.toUpperCase(), display };
}

/**
 * Normalizes a word list (keeping its order), rejects duplicates, and warns about words
 * that make "find each word once" ambiguous: a word inside another (forwards or
 * backwards) and palindromes.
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
        `Words "${first}" and "${display}" are the same once spaces, hyphens and ` +
          `apostrophes are removed (${word}). Remove one of them.`,
      );
    }
    seen.set(word, display);
  }

  const warnings: string[] = [];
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
