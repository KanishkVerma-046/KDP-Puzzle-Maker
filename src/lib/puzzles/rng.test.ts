import { describe, expect, it } from 'vitest';
import { createRng, deriveSeed, hashString, seedToUint32 } from './rng';
import { forEachSeed } from './__tests__/helpers';

const take = (seed: number | string, n: number) => {
  const rng = createRng(seed);
  return Array.from({ length: n }, () => rng.next());
};

// GOLDEN VALUES. Do not edit to make a failing test pass.
// Sellers regenerate books from a seed. If these numbers change, every existing seed
// produces a different puzzle and nobody can reproduce a book they already published.
// The values come from bryc's reference mulberry32 and cyrb53 code, not from rng.ts.
describe('golden values', () => {
  it('number seed 1', () => {
    expect(take(1, 10)).toEqual([
      0.6270739405881613, 0.002735721180215478, 0.5274470399599522, 0.9810509674716741,
      0.9683778982143849, 0.281103502959013, 0.6128388606011868, 0.7207431411370635,
      0.425796952098608, 0.9948229456786066,
    ]);
  });

  it('number seed 2026', () => {
    expect(take(2026, 10)).toEqual([
      0.45540769933722913, 0.30849614599719644, 0.6611574492417276, 0.6184752183035016,
      0.15228010178543627, 0.22184331016615033, 0.682859911583364, 0.8014086990151554,
      0.29346877010539174, 0.042668113484978676,
    ]);
  });

  it('string seed "christmas-2026"', () => {
    expect(hashString('christmas-2026')).toBe(2094270013);
    expect(take('christmas-2026', 10)).toEqual([
      0.06515236245468259, 0.9038020400330424, 0.7983514359220862, 0.6597329389769584,
      0.22974754543974996, 0.5873163735959679, 0.04907249193638563, 0.0592428264208138,
      0.09316743817180395, 0.4347399917896837,
    ]);
  });

  it('string seed "puzzle"', () => {
    expect(hashString('puzzle')).toBe(790427624);
    expect(take('puzzle', 10)).toEqual([
      0.16844988684169948, 0.019508759956806898, 0.7962182753253728, 0.4745143682230264,
      0.18325216346420348, 0.8227715864777565, 0.9920411128550768, 0.07030427549034357,
      0.4295944224577397, 0.7492056891787797,
    ]);
  });

  it('int(1, 6) with seed 2026', () => {
    const rng = createRng(2026);
    expect(Array.from({ length: 10 }, () => rng.int(1, 6))).toEqual([2, 1, 1, 1, 6, 1, 5, 2, 3, 3]);
  });

  it('shuffle of 0..9 with seed 2026', () => {
    const items = Array.from({ length: 10 }, (_, i) => i);
    expect(createRng(2026).shuffle(items)).toEqual([4, 8, 1, 0, 2, 7, 9, 6, 3, 5]);
  });

  it('fork("puzzle-17") of seed 2026', () => {
    const child = createRng(2026).fork('puzzle-17');
    expect(child.seed).toBe(3609001134);
    expect(Array.from({ length: 5 }, () => child.next())).toEqual([
      0.8283868147991598, 0.4962977687828243, 0.1530651745852083, 0.7000963429454714,
      0.5714986505918205,
    ]);
  });
});

describe('seeds', () => {
  it('same seed gives an identical sequence', () => {
    forEachSeed(20, (seed) => {
      expect(take(seed, 50)).toEqual(take(seed, 50));
    });
  });

  it('different seeds give different sequences', () => {
    expect(take(1, 10)).not.toEqual(take(2, 10));
    expect(take('a', 10)).not.toEqual(take('b', 10));
    expect(take('1', 10)).not.toEqual(take(1, 10));
  });

  it('normalises number seeds to uint32', () => {
    expect(seedToUint32(0)).toBe(0);
    expect(seedToUint32(-1)).toBe(4294967295);
    expect(seedToUint32(4294967296 + 5)).toBe(5);
    expect(take(-1, 5)).toEqual(take(4294967295, 5));
  });

  it('exposes the normalised seed', () => {
    expect(createRng(7).seed).toBe(7);
    expect(createRng('christmas-2026').seed).toBe(2094270013);
  });

  it('rejects seeds that cannot be normalised', () => {
    expect(() => createRng(Number.NaN)).toThrow(/seed/i);
    expect(() => createRng(Number.POSITIVE_INFINITY)).toThrow(/seed/i);
    expect(() => createRng(1.5)).toThrow(/integer/i);
  });

  it('next() stays in [0, 1)', () => {
    forEachSeed(10, (seed) => {
      for (const x of take(seed, 1000)) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThan(1);
      }
    });
  });
});

describe('int()', () => {
  it('hits both ends and never leaves the range', () => {
    const rng = createRng('int-range');
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      const x = rng.int(-3, 3);
      expect(Number.isInteger(x)).toBe(true);
      expect(x).toBeGreaterThanOrEqual(-3);
      expect(x).toBeLessThanOrEqual(3);
      seen.add(x);
    }
    expect([...seen].sort((a, b) => a - b)).toEqual([-3, -2, -1, 0, 1, 2, 3]);
  });

  it('returns min when min === max', () => {
    expect(createRng(1).int(5, 5)).toBe(5);
  });

  it('handles the full 32-bit range', () => {
    const rng = createRng(3);
    for (let i = 0; i < 100; i++) {
      const x = rng.int(0, 4294967295);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(4294967295);
    }
  });

  it('is roughly uniform', () => {
    // 60 000 draws over 6 buckets: expected 10 000 each. A ±5% band is ~12 standard
    // deviations wide, so this only fails on real bias, never on bad luck.
    const rng = createRng('uniform');
    const counts = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 60000; i++) counts[rng.int(0, 5)]! += 1;
    for (const c of counts) {
      expect(c).toBeGreaterThan(9500);
      expect(c).toBeLessThan(10500);
    }
  });

  it('throws on bad bounds', () => {
    const rng = createRng(1);
    expect(() => rng.int(5, 4)).toThrow(/min.*max/i);
    expect(() => rng.int(0.5, 4)).toThrow(/integer/i);
    expect(() => rng.int(0, Number.NaN)).toThrow(/integer/i);
    expect(() => rng.int(0, 4294967296)).toThrow(/range/i);
  });
});

describe('bool()', () => {
  it('respects the extremes', () => {
    const rng = createRng(1);
    for (let i = 0; i < 200; i++) {
      expect(rng.bool(0)).toBe(false);
      expect(rng.bool(1)).toBe(true);
    }
  });

  it('defaults to roughly even', () => {
    const rng = createRng('coin');
    let heads = 0;
    for (let i = 0; i < 10000; i++) if (rng.bool()) heads++;
    expect(heads).toBeGreaterThan(4700);
    expect(heads).toBeLessThan(5300);
  });

  it('throws on a probability outside [0, 1]', () => {
    const rng = createRng(1);
    expect(() => rng.bool(-0.1)).toThrow(/probability/i);
    expect(() => rng.bool(1.1)).toThrow(/probability/i);
    expect(() => rng.bool(Number.NaN)).toThrow(/probability/i);
  });
});

describe('pick()', () => {
  it('returns every element eventually', () => {
    const rng = createRng(1);
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) seen.add(rng.pick(['a', 'b', 'c']));
    expect([...seen].sort()).toEqual(['a', 'b', 'c']);
  });

  it('throws on an empty array', () => {
    expect(() => createRng(1).pick([])).toThrow(/empty/i);
  });
});

describe('shuffle()', () => {
  it('returns a permutation and leaves the input untouched', () => {
    forEachSeed(20, (seed) => {
      const input = Object.freeze(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
      const out = createRng(seed).shuffle(input);
      expect(out).not.toBe(input);
      expect([...out].sort()).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
      expect(input).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
    });
  });

  it('actually reorders', () => {
    const items = Array.from({ length: 20 }, (_, i) => i);
    expect(createRng(1).shuffle(items)).not.toEqual(items);
  });

  it('handles empty and single-element arrays', () => {
    expect(createRng(1).shuffle([])).toEqual([]);
    expect(createRng(1).shuffle([42])).toEqual([42]);
  });
});

describe('weightedPick()', () => {
  it('never picks a zero-weight item', () => {
    const rng = createRng(1);
    for (let i = 0; i < 2000; i++) {
      expect(rng.weightedPick(['never', 'yes', 'also-never'], [0, 1, 0])).toBe('yes');
    }
  });

  it('roughly follows the weights', () => {
    // Expected 1000 / 3000 / 6000; bands are > 10 standard deviations wide.
    const rng = createRng('weights');
    const counts: Record<string, number> = { a: 0, b: 0, c: 0 };
    for (let i = 0; i < 10000; i++) counts[rng.weightedPick(['a', 'b', 'c'], [1, 3, 6])]! += 1;
    expect(counts.a).toBeGreaterThan(800);
    expect(counts.a).toBeLessThan(1200);
    expect(counts.b).toBeGreaterThan(2700);
    expect(counts.b).toBeLessThan(3300);
    expect(counts.c).toBeGreaterThan(5600);
    expect(counts.c).toBeLessThan(6400);
  });

  it('throws on bad input', () => {
    const rng = createRng(1);
    expect(() => rng.weightedPick([], [])).toThrow(/empty/i);
    expect(() => rng.weightedPick(['a', 'b'], [1])).toThrow(/match/i);
    expect(() => rng.weightedPick(['a', 'b'], [0, 0])).toThrow(/positive/i);
    expect(() => rng.weightedPick(['a', 'b'], [-1, 2])).toThrow(/negative/i);
    expect(() => rng.weightedPick(['a', 'b'], [1, Number.NaN])).toThrow(/finite/i);
  });
});

describe('deriveSeed()', () => {
  it('createRng(deriveSeed(s, label)) gives the same sequence as createRng(s).fork(label)', () => {
    const parents = [0, 1, 2026, -1, 4294967295, 'christmas-2026', 'puzzle', ''];
    const labels = ['puzzle-17', 'item-0', 'Animals: Lion', '', 'é ü'];
    for (const parent of parents) {
      for (const label of labels) {
        const derived = createRng(deriveSeed(parent, label));
        const forked = createRng(parent).fork(label);
        expect(derived.seed, `${String(parent)} / ${label}`).toBe(forked.seed);
        expect(take(derived.seed, 20)).toEqual(Array.from({ length: 20 }, () => forked.next()));
      }
    }
  });

  it('matches the fork golden value', () => {
    expect(deriveSeed(2026, 'puzzle-17')).toBe(3609001134);
  });

  it('rejects the same seeds createRng rejects', () => {
    expect(() => deriveSeed(1.5, 'x')).toThrow(/integer/);
    expect(() => deriveSeed(Number.NaN, 'x')).toThrow(/finite/);
  });
});

describe('fork()', () => {
  it('same label gives the same child', () => {
    expect(createRng(5).fork('x').next()).toBe(createRng(5).fork('x').next());
  });

  it('different labels give different children', () => {
    const parent = createRng(5);
    const a = parent.fork('puzzle-3');
    const b = parent.fork('puzzle-17');
    expect(a.seed).not.toBe(b.seed);
    expect([a.next(), a.next()]).not.toEqual([b.next(), b.next()]);
  });

  it('different parents give different children for the same label', () => {
    expect(createRng(1).fork('x').seed).not.toBe(createRng(2).fork('x').seed);
  });

  it('does not advance the parent', () => {
    const forked = createRng(9);
    forked.fork('a');
    forked.fork('b');
    expect(Array.from({ length: 10 }, () => forked.next())).toEqual(take(9, 10));
  });

  it('does not depend on how far the parent has advanced', () => {
    const fresh = createRng(9).fork('puzzle-17');
    const used = createRng(9);
    for (let i = 0; i < 100; i++) used.next();
    expect(used.fork('puzzle-17').seed).toBe(fresh.seed);
  });

  it('children are independent of each other', () => {
    // Consuming one child must not change another.
    const parent = createRng(9);
    const a = parent.fork('a');
    for (let i = 0; i < 100; i++) a.next();
    expect(parent.fork('b').next()).toBe(createRng(9).fork('b').next());
  });
});
