import { createRng, type Seed } from '../rng';

/**
 * The words of puzzle `index` when puzzles share one list: rounds of the list, each shuffled
 * by the deck's seed, are dealt in order, `count` to a puzzle, skipping (and keeping for the
 * next puzzle) a word the puzzle already has. `words` must be distinct, `count` at most their number.
 */
export function dealWords<T>(words: readonly T[], count: number, seed: Seed, index: number): T[] {
  const rng = createRng(seed);
  const queue: T[] = [];
  let rounds = 0;
  let hand: T[] = [];
  for (let puzzle = 0; puzzle <= index; puzzle++) {
    hand = [];
    for (let i = 0; hand.length < count; ) {
      if (i === queue.length) queue.push(...rng.fork(`round-${rounds++}`).shuffle(words));
      if (hand.includes(queue[i]!)) i++;
      else hand.push(queue.splice(i, 1)[0]!);
    }
  }
  return hand;
}
