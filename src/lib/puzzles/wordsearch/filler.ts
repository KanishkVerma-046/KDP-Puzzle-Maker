import { latestVersion, type VersionTable } from '../versions';
import type { FillerMode } from './types';

export const LETTERS: readonly string[] = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];

/**
 * English letter frequencies in %, A–Z (Lewand, "Cryptological Mathematics").
 * VERSIONED: never edit; add `_V2` and a `LETTER_FREQUENCIES[2]` entry instead.
 */
export const ENGLISH_FREQUENCY_V1: readonly number[] = Object.freeze([
  8.167, 1.492, 2.782, 4.253, 12.702, 2.228, 2.015, 6.094, 6.966, 0.153, 0.772, 4.025, 2.406,
  6.749, 7.507, 1.929, 0.095, 5.987, 6.327, 9.056, 2.758, 0.978, 2.36, 0.15, 1.974, 0.074,
]);

export const LETTER_FREQUENCIES: VersionTable<readonly number[]> = Object.freeze({
  1: ENGLISH_FREQUENCY_V1,
});

export const LATEST_LETTER_FREQUENCY_VERSION = latestVersion(LETTER_FREQUENCIES);

/** Share of the 'wordLetters' weight that comes from the word list (the rest: English). */
const WORD_LETTER_SHARE = 0.5;

/**
 * Filler letter weights, A–Z. 'frequency' follows English. 'wordLetters' blends English
 * with the letter mix of the word list, so the filler is full of near-misses. Every
 * letter keeps a non-zero weight in both modes.
 */
export function fillerWeights(
  mode: FillerMode,
  words: readonly string[],
  frequency: readonly number[],
): number[] {
  const total = frequency.reduce((a, b) => a + b, 0);
  const english = frequency.map((f) => f / total);
  if (mode === 'frequency') return english;

  const counts = new Array<number>(26).fill(0);
  let letters = 0;
  for (const word of words) {
    for (let i = 0; i < word.length; i++) counts[word.charCodeAt(i) - 65]++;
    letters += word.length;
  }
  return english.map(
    (e, i) => (1 - WORD_LETTER_SHARE) * e + WORD_LETTER_SHARE * (counts[i] / letters),
  );
}
