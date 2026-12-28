import { createRng, type Rng } from '../rng';
import { resolveVersion } from '../versions';
import { BLOCKLISTS, type Blocklist } from '../wordsearch/blocklist';
import { normalizeWords, type NormalizedWord } from '../wordsearch/normalize';
import { dealWords } from './deal';
import { MAX_SCRAMBLE_LETTERS } from './limits';
import type { ScrambleOptions, ScrambleResult } from './types';

export const SCRAMBLE_OUTPUT_VERSION = 1;

/** Shuffles tried before every order of a short word is listed. */
const TRIES = 200;
/** The most orders listed (8 different letters). */
const LIST_LIMIT = 40_320;

export class ScrambleError extends Error {
  override name = 'ScrambleError';
}

/** How many different orders the letters have. */
function orders(word: string): number {
  const seen = new Map<string, number>();
  let count = 1;
  [...word].forEach((letter, i) => {
    const n = (seen.get(letter) ?? 0) + 1;
    seen.set(letter, n);
    count = (count * (i + 1)) / n;
  });
  return count;
}

/** Every different order of the letters, in alphabetical order. */
function allOrders(word: string): string[] {
  const letters = [...word].sort();
  const used = letters.map(() => false);
  const out: string[] = [];
  const build = (prefix: string) => {
    if (prefix.length === letters.length) return void out.push(prefix);
    for (let i = 0; i < letters.length; i++) {
      // Of two equal letters only the first unused one may go next, so no order comes twice.
      if (used[i] || (i > 0 && letters[i] === letters[i - 1] && !used[i - 1])) continue;
      used[i] = true;
      build(prefix + letters[i]);
      used[i] = false;
    }
  };
  build('');
  return out;
}

/** A random order of `word` that `ok` accepts, or null when it has none. */
const tooManyToList = (word: string) => orders(word) > LIST_LIMIT;

function pick(word: string, ok: (order: string) => boolean, rng: Rng): string | null {
  const letters = [...word];
  for (let i = 0; i < TRIES; i++) {
    const order = rng.shuffle(letters).join('');
    if (ok(order)) return order;
  }
  if (tooManyToList(word)) return null;
  const accepted = allOrders(word).filter(ok);
  return accepted.length > 0 ? rng.pick(accepted) : null;
}

function checkWords(words: readonly string[], { strict }: Blocklist): NormalizedWord[] {
  const normalized = normalizeWords(words).words;
  for (const { word, display } of normalized) {
    if (word.length > MAX_SCRAMBLE_LETTERS) throw new ScrambleError(`"${display}" has ${word.length} letters; the most is ${MAX_SCRAMBLE_LETTERS} letters.`);
    if (strict.some((b) => word.includes(b))) throw new ScrambleError(`"${display}" can’t be used: it is on the blocklist.`);
  }
  return normalized;
}

/**
 * One word scramble: `count` words of the list, each in another order of its own letters.
 * A scramble never spells its own word, another listed word or a blocked word; two words of
 * a puzzle get different scrambles where they can. A word left with no such order is refused.
 */
export function generateScramble({ words, count = words.length, deck, blocklistVersion, seed }: ScrambleOptions): ScrambleResult {
  const { version, value: blocklist } = resolveVersion('Blocklist', BLOCKLISTS, blocklistVersion);
  const list = checkWords(words, blocklist);
  if (!Number.isInteger(count) || count < 1 || count > list.length) {
    throw new ScrambleError(`The list has ${list.length} words, so a puzzle can’t take ${count}.`);
  }
  const rng = createRng(seed);
  const chosen = deck ? dealWords(list, count, deck.seed, deck.index) : rng.fork('words').shuffle(list).slice(0, count);
  const listed = new Set(list.map((w) => w.word));
  const blocked = [...blocklist.strict, ...blocklist.gridOnly];
  const used = new Set<string>();

  const entries = chosen.map(({ word, display }, i) => {
    if (new Set(word).size === 1) throw new ScrambleError(`"${display}" can’t be scrambled: its letters are all the same. Remove or change it.`);
    const ok = (order: string) => order !== word && !listed.has(order) && !blocked.some((b) => order.includes(b));
    const own = rng.fork(`word-${i}`);
    const scrambled = pick(word, (order) => !used.has(order) && ok(order), own) ?? pick(word, ok, own);
    if (scrambled === null) {
      const why = tooManyToList(word) ? 'no other order of its letters that could be used was found' : 'every other order of its letters spells another listed word or a blocked word';
      throw new ScrambleError(`"${display}" can’t be scrambled: ${why}. Remove or change it.`);
    }
    used.add(scrambled);
    return { display, word, scrambled };
  });

  return {
    entries,
    seed,
    settings: { words: [...words], count, ...(deck && { deck }), blocklistVersion: version },
    outputVersion: SCRAMBLE_OUTPUT_VERSION,
  };
}
