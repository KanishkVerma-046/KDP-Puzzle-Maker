import { describe, expect, it } from 'vitest';
import { expectDeterministic, forEachSeed } from './helpers';

describe('forEachSeed()', () => {
  it('runs the check once per seed, with distinct deterministic seeds', () => {
    const first: number[] = [];
    const second: number[] = [];
    forEachSeed(5, (seed) => void first.push(seed));
    forEachSeed(5, (seed) => void second.push(seed));
    expect(first).toHaveLength(5);
    expect(new Set(first).size).toBe(5);
    expect(second).toEqual(first);
  });

  it('names the failing seed in the error', () => {
    expect(() =>
      forEachSeed(10, (seed) => {
        if (seed === 4) throw new Error('boom');
      }),
    ).toThrow('seed 4: boom');
  });
});

describe('expectDeterministic()', () => {
  it('passes for a pure function of the seed', () => {
    expect(() => expectDeterministic((seed) => ({ seed, list: [seed, seed] }), 3)).not.toThrow();
  });

  it('fails when two runs differ', () => {
    let calls = 0;
    expect(() => expectDeterministic(() => ({ calls: calls++ }), 3)).toThrow();
  });
});
