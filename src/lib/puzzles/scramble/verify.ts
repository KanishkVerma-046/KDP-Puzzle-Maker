import { BLOCKLISTS } from '../wordsearch/blocklist';
import { normalizeWord } from '../wordsearch/normalize';
import type { ScrambleResult } from './types';

const sorted = (word: string) => [...word].sort().join('');

/** Checks a word scramble: every entry is a listed word, its letters in an order that spells none. Never throws. */
export function verifyScramble(result: ScrambleResult): { ok: boolean; problems: string[] } {
  try {
    const { entries, settings } = result;
    const problems: string[] = [];
    const listed = new Set(settings.words.map((w) => normalizeWord(w).word));
    const blocklist = BLOCKLISTS[settings.blocklistVersion]!;
    const blocked = [...blocklist.strict, ...blocklist.gridOnly];
    if (entries.length !== settings.count) problems.push(`The puzzle has ${entries.length} words, not ${settings.count}.`);
    if (new Set(entries.map((e) => e.word)).size !== entries.length) problems.push('A word comes twice.');
    for (const { display, word, scrambled } of entries) {
      if (!listed.has(word) || normalizeWord(display).word !== word) problems.push(`${display} is not a listed word.`);
      if (scrambled === word) problems.push(`${display} is not scrambled.`);
      else if (sorted(scrambled) !== sorted(word)) problems.push(`${scrambled} is not the letters of ${display}.`);
      else if (listed.has(scrambled)) problems.push(`${scrambled} is another listed word.`);
      if (blocked.some((b) => scrambled.includes(b))) problems.push(`The scramble of ${display} spells a blocked word.`);
    }
    return { ok: problems.length === 0, problems };
  } catch (error) {
    return { ok: false, problems: [`The puzzle can’t be read: ${error instanceof Error ? error.message : String(error)}`] };
  }
}
