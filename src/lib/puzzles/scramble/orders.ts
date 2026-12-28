/*
 * The orders a word's letters can take, for the engine and for the book builder's check
 * of a short word (no engine code here, so page bundles can import it).
 */

/** The most orders listed (8 different letters). */
const LIST_LIMIT = 40_320;

/** How many different orders the letters have. */
export function orderCount(word: string): number {
  const seen = new Map<string, number>();
  let count = 1;
  [...word].forEach((letter, i) => {
    const n = (seen.get(letter) ?? 0) + 1;
    seen.set(letter, n);
    count = (count * (i + 1)) / n;
  });
  return count;
}

export const tooManyToList = (word: string) => orderCount(word) > LIST_LIMIT;

/** Every different order of the letters, in alphabetical order. */
export function allOrders(word: string): string[] {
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
