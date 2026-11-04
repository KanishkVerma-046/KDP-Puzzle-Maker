import { BLOCKLIST_GRID_ONLY, BLOCKLIST_STRICT } from '@lib/puzzles/wordsearch/blocklist';
import { normalizeWord } from '@lib/puzzles/wordsearch/normalize';

/*
 * Themed word lists (data/wordlists/<id>.json, CC BY 4.0). Every list is checked when the
 * site builds (catalog.ts), so a bad list fails the build instead of a visitor's puzzle.
 */

export type WordListAudience = 'kids' | 'adults' | 'all';
const AUDIENCES: readonly WordListAudience[] = ['kids', 'adults', 'all'];

export interface WordList {
  /** The file name without .json; also the `theme` URL parameter. */
  id: string;
  title: string;
  audience: WordListAudience;
  /** Display forms, one per entry ("Rolling Pin"). */
  words: string[];
  /** True once the owner has reviewed the list. */
  reviewed: boolean;
}

/** A list in the theme picker: everything but its words, which load on demand. */
export interface WordListInfo {
  id: string;
  title: string;
  audience: WordListAudience;
  count: number;
}

/** Letters per word in a list (grid form), so every word fits a 15 × 15 grid. */
export const WORD_LIST_LIMITS = { minLetters: 3, maxLetters: 15 } as const;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** A word on either blocklist tier: containing a strict word, or being a grid-only word. */
export function isBlocked(gridWord: string): boolean {
  return BLOCKLIST_STRICT.some((b) => gridWord.includes(b)) || BLOCKLIST_GRID_ONLY.includes(gridWord);
}

/** Everything wrong with a parsed list file, in order; empty when it passes. */
export function wordListProblems(raw: unknown, fileId: string): string[] {
  if (!isRecord(raw)) return ['a word list must be a JSON object'];
  const problems: string[] = [];
  if (raw.id !== fileId) problems.push(`id "${String(raw.id)}" does not match the file name "${fileId}.json"`);
  if (typeof raw.title !== 'string' || raw.title.trim() === '') problems.push('title must be a non-empty string');
  if (!AUDIENCES.includes(raw.audience as WordListAudience)) {
    problems.push(`audience must be ${AUDIENCES.slice(0, -1).join(', ')} or ${AUDIENCES.at(-1)}, got "${String(raw.audience)}"`);
  }
  if (typeof raw.reviewed !== 'boolean') problems.push('reviewed must be true or false');
  const { words } = raw;
  if (!Array.isArray(words) || words.length === 0 || !words.every((w) => typeof w === 'string')) {
    problems.push('words must be a non-empty array of strings');
    return problems;
  }

  const seen = new Map<string, string>();
  const { minLetters, maxLetters } = WORD_LIST_LIMITS;
  for (const entry of words as string[]) {
    const display = entry.trim();
    let word: string;
    try {
      word = normalizeWord(display).word;
    } catch (error) {
      const bad = /contains "(.+?)"/.exec((error as Error).message)?.[1];
      problems.push(
        bad
          ? `"${display}" contains "${bad}"; only letters A–Z (accents, spaces, hyphens and apostrophes are fine)`
          : `"${display}" has ${display.replace(/\P{L}/gu, '').length} letters; words need ${minLetters} to ${maxLetters}`,
      );
      continue;
    }
    const first = seen.get(word);
    if (first !== undefined) {
      problems.push(`"${display}" repeats "${first}" (both are ${word} in the grid)`);
      continue;
    }
    seen.set(word, display);
    if (word.length > maxLetters) {
      problems.push(`"${display}" has ${word.length} letters; words need ${minLetters} to ${maxLetters}`);
    } else if (isBlocked(word)) {
      problems.push(`"${display}" is on the blocklist`);
    }
  }
  // A word inside another (SNOW in SNOWMAN) would be found twice in every grid holding both.
  for (const [word, display] of seen) {
    for (const [other, otherDisplay] of seen) {
      if (other !== word && other.includes(word)) problems.push(`"${display}" is inside "${otherDisplay}"; keep one of them`);
    }
  }
  return problems;
}

/** The list, typed, or one error naming the file and listing every problem. */
export function validateWordList(raw: unknown, fileId: string): WordList {
  const problems = wordListProblems(raw, fileId);
  if (problems.length > 0) {
    throw new Error(`data/wordlists/${fileId}.json:\n${problems.map((p) => `- ${p}`).join('\n')}`);
  }
  return raw as unknown as WordList;
}
