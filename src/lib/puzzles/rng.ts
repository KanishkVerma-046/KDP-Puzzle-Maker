/**
 * Seeded pseudo-random numbers for every puzzle engine.
 *
 * Same seed, same sequence, on every JS engine. Puzzles and books must be reproducible,
 * so engines take an `Rng` and never use the global unseeded source.
 *
 * The algorithms below are part of the public contract: changing them changes every
 * puzzle generated from an existing seed. Golden-value tests in `rng.test.ts` guard this.
 */

/** A seed: any integer (normalised to uint32) or any string (hashed to uint32). */
export type Seed = number | string;

/** A deterministic random source. Create with {@link createRng}. */
export interface Rng {
  /** The normalised uint32 seed this generator started from. */
  readonly seed: number;
  /** Float in [0, 1). */
  next(): number;
  /** Integer in [min, max], both inclusive, without modulo bias. */
  int(min: number, max: number): number;
  /** `true` with probability `p` (default 0.5). */
  bool(p?: number): boolean;
  /** One element, uniformly. Throws on an empty array. */
  pick<T>(items: readonly T[]): T;
  /** A shuffled copy (Fisher–Yates). The input is not modified. */
  shuffle<T>(items: readonly T[]): T[];
  /** One element, with probability proportional to its weight. */
  weightedPick<T>(items: readonly T[], weights: readonly number[]): T;
  /**
   * An independent child generator derived from this generator's seed and `label`.
   * Depends only on (seed, label): it does not advance this generator and does not
   * depend on how many values have been drawn from it. Use one fork per puzzle, e.g.
   * `rng.fork('puzzle-17')`, so editing puzzle 3 never changes puzzle 17.
   */
  fork(label: string): Rng;
}

const UINT32 = 0x1_0000_0000;

/**
 * 32-bit string hash: the low 32 bits of cyrb53 (bryc, public domain), i.e. its `h1`.
 * Hashes UTF-16 code units, so it gives the same result in every JS engine.
 * `seed` lets one string hash to many independent values (used by `fork`).
 */
export function hashString(str: string, seed = 0): number {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  return h1 >>> 0;
}

/**
 * Normalises a seed to uint32. Strings are hashed with {@link hashString}; integers are
 * taken modulo 2^32 (so -1 becomes 4294967295). Throws on NaN, ±Infinity and fractions.
 */
export function seedToUint32(seed: Seed): number {
  if (typeof seed === 'string') return hashString(seed);
  if (!Number.isFinite(seed)) throw new Error(`Seed must be a finite number or a string, got ${seed}`);
  if (!Number.isInteger(seed)) throw new Error(`Number seed must be an integer, got ${seed}`);
  return ((seed % UINT32) + UINT32) % UINT32;
}

/**
 * The seed of `createRng(parentSeed).fork(label)`, without making either generator, so
 * `createRng(deriveSeed(s, label))` gives exactly the sequence of `createRng(s).fork(label)`.
 * Used to seed each puzzle of a book from the book seed and the puzzle's label.
 */
export function deriveSeed(parentSeed: Seed, label: string): number {
  return hashString(label, seedToUint32(parentSeed));
}

/** Creates a seeded generator (mulberry32, by Tommy Ettinger, on a uint32 state). */
export function createRng(seed: Seed): Rng {
  const initial = seedToUint32(seed);
  let state = initial;

  const uint32 = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };

  const next = (): number => uint32() / UINT32;

  const int = (min: number, max: number): number => {
    if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max)) {
      throw new Error(`int() bounds must be integers, got ${min} and ${max}`);
    }
    if (min > max) throw new Error(`int() needs min <= max, got min ${min} > max ${max}`);
    const range = max - min + 1;
    if (range > UINT32) throw new Error(`int() range must be at most 2^32 values, got ${range}`);
    // Rejection sampling: discard draws from the incomplete top block to avoid modulo bias.
    const limit = Math.floor(UINT32 / range) * range;
    let x = uint32();
    while (x >= limit) x = uint32();
    return min + (x % range);
  };

  const requireItems = (items: readonly unknown[], fn: string): void => {
    if (items.length === 0) throw new Error(`${fn}() needs a non-empty array`);
  };

  return {
    seed: initial,
    next,
    int,

    bool(p = 0.5) {
      if (!(p >= 0 && p <= 1)) throw new Error(`bool() probability must be in [0, 1], got ${p}`);
      return next() < p;
    },

    pick<T>(items: readonly T[]): T {
      requireItems(items, 'pick');
      return items[int(0, items.length - 1)] as T;
    },

    shuffle<T>(items: readonly T[]): T[] {
      const out = items.slice();
      for (let i = out.length - 1; i > 0; i--) {
        const j = int(0, i);
        [out[i], out[j]] = [out[j] as T, out[i] as T];
      }
      return out;
    },

    weightedPick<T>(items: readonly T[], weights: readonly number[]): T {
      requireItems(items, 'weightedPick');
      if (weights.length !== items.length) {
        throw new Error(
          `weightedPick() weights must match items: ${weights.length} weights for ${items.length} items`,
        );
      }
      let total = 0;
      for (const w of weights) {
        if (!Number.isFinite(w)) throw new Error(`weightedPick() weights must be finite, got ${w}`);
        if (w < 0) throw new Error(`weightedPick() weights must not be negative, got ${w}`);
        total += w;
      }
      if (total <= 0) throw new Error('weightedPick() needs at least one positive weight');

      const r = next() * total;
      let cumulative = 0;
      let last = 0;
      for (let i = 0; i < items.length; i++) {
        const w = weights[i] as number;
        if (w === 0) continue;
        cumulative += w;
        last = i;
        if (r < cumulative) return items[i] as T;
      }
      // Float rounding can leave r just above the final sum: use the last positive weight.
      return items[last] as T;
    },

    fork(label: string): Rng {
      return createRng(deriveSeed(initial, label));
    },
  };
}
