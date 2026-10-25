import { describe, expect, it } from 'vitest';
import { createRng } from '../rng';
import { expectDeterministic, forEachSeed } from '../__tests__/helpers';
import { BLOCKLIST } from './blocklist';
import { DIRECTION_AXIS, DIRECTION_VECTORS, DIRECTIONS } from './directions';
import { generateWordSearch } from './generate';
import { normalizeWords } from './normalize';
import { wordSearchPresets, type WordSearchDifficulty } from './presets';
import { findOccurrences } from './scan';
import type { Cell, WordSearchOptions, WordSearchResult } from './types';
import { verifyWordSearch } from './verify';

// Test pool: no word contains another (forwards or backwards), no palindromes, no
// blocked words. The first test below keeps it that way.
const POOL = [
  'Alpaca', 'Antelope', 'Armadillo', 'Badger', 'Barracuda', 'Beaver', 'Bison', 'Bobcat',
  'Buffalo', 'Butterfly', 'Camel', 'Canary', 'Caribou', 'Chameleon', 'Cheetah', 'Chipmunk',
  'Cobra', 'Cougar', 'Coyote', 'Cricket', 'Crocodile', 'Dolphin', 'Donkey', 'Dragonfly',
  'Eagle', 'Falcon', 'Ferret', 'Flamingo', 'Gazelle', 'Gecko', 'Giraffe', 'Gopher',
  'Gorilla', 'Hamster', 'Hedgehog', 'Heron', 'Hippo', 'Hyena', 'Iguana', 'Jackal', 'Jaguar',
  'Kangaroo', 'Koala', 'Lemur', 'Leopard', 'Lizard', 'Lobster', 'Macaw', 'Meerkat',
  'Mongoose', 'Monkey', 'Moose', 'Ocelot', 'Ostrich', 'Otter', 'Panda', 'Panther', 'Parrot',
  'Pelican', 'Penguin', 'Pigeon', 'Porcupine', 'Puffin', 'Python', 'Rabbit', 'Reindeer',
  'Salmon', 'Scorpion', 'Sparrow', 'Squirrel', 'Tarantula', 'Tiger', 'Toucan', 'Turtle',
  'Walrus', 'Weasel', 'Wombat', 'Zebra',
];

const DIFFICULTIES: readonly WordSearchDifficulty[] = ['easy', 'medium', 'hard'];
const SIZES = [10, 15, 20, 25] as const;
const WORD_COUNT: Record<(typeof SIZES)[number], number> = { 10: 8, 15: 15, 20: 22, 25: 28 };

/** `count` pool words that fit in `size`, chosen by a seeded shuffle. */
function pickWords(seed: number, size: number, count: number): string[] {
  return createRng(`pool-${seed}`)
    .shuffle(POOL)
    .filter((w) => w.length <= size)
    .slice(0, count);
}

const cellKey = (cells: readonly Cell[]) =>
  cells
    .map((c) => `${c.row},${c.col}`)
    .sort()
    .join(' ');

const reverse = (s: string) => [...s].reverse().join('');

/** Every property the engine promises, checked independently of verifyWordSearch. */
function expectValidPuzzle(result: WordSearchResult, blocklist: readonly string[] = BLOCKLIST) {
  expect(verifyWordSearch(result, blocklist)).toEqual({ ok: true, problems: [] });

  const { grid, placements, settings } = result;
  expect(grid).toHaveLength(settings.rows);
  for (const row of grid) {
    expect(row).toHaveLength(settings.cols);
    for (const ch of row) expect(ch).toMatch(/^[A-Z]$/);
  }

  expect(placements.map((p) => p.display)).toEqual(settings.words);
  for (const p of placements) {
    expect(settings.directions).toContain(p.direction);
    const { dRow, dCol } = DIRECTION_VECTORS[p.direction];
    expect(p.cells).toEqual(
      [...p.word].map((_, i) => ({ row: p.start.row + dRow * i, col: p.start.col + dCol * i })),
    );
    expect(p.cells.map((c) => grid[c.row][c.col]).join('')).toBe(p.word);

    // Exactly once, in any of the 8 directions, and at the recorded placement.
    const found = findOccurrences(grid, p.word);
    expect(found, `${p.word} occurrences`).toHaveLength(1);
    expect(cellKey(found[0].cells)).toBe(cellKey(p.cells));
  }

  for (const blocked of blocklist) {
    expect(findOccurrences(grid, blocked.toUpperCase()), `blocked ${blocked}`).toEqual([]);
  }
}

const base = (seed: WordSearchOptions['seed']): WordSearchOptions => ({
  words: pickWords(1, 15, 15),
  size: 15,
  directions: wordSearchPresets.hard.directions,
  seed,
});

describe('test word pool', () => {
  it('is clean: no containment, palindromes or blocked words', () => {
    expect(normalizeWords(POOL).warnings).toEqual([]);
    for (const { word } of normalizeWords(POOL).words) {
      for (const blocked of BLOCKLIST) {
        expect(word.includes(blocked) || reverse(word).includes(blocked), word).toBe(false);
      }
    }
  });
});

describe('generateWordSearch()', () => {
  it('makes valid puzzles across 300 seeds, four sizes and three presets', () => {
    forEachSeed(300, (seed) => {
      const size = SIZES[seed % SIZES.length];
      const preset = wordSearchPresets[DIFFICULTIES[Math.floor(seed / 4) % 3]];
      const result = generateWordSearch({
        words: pickWords(seed, size, WORD_COUNT[size]),
        size,
        directions: preset.directions,
        filler: preset.filler,
        seed,
      });
      expect(result.warnings).toEqual([]);
      expectValidPuzzle(result);
    });
  });

  it('matches the golden puzzle', () => {
    // GOLDEN VALUES. Do not edit to make a failing test pass: sellers regenerate books
    // from seeds, so any change here changes puzzles that are already published.
    // (A custom empty blocklist keeps edits to BLOCKLIST from affecting this.)
    const result = generateWordSearch({
      words: ['Tiger', 'Zebra', 'Otter', 'Panda', 'Koala', 'Lemur'],
      size: 10,
      directions: wordSearchPresets.hard.directions,
      filler: 'wordLetters',
      seed: 'golden',
      blocklist: [],
    });
    expect(result.grid.map((row) => row.join(''))).toEqual([
      'ESIREPSTEM', 'PTAAELGTAS', 'PRREDTEBLM', 'RAEARNTEAR', 'TRVMCOAOOO',
      'IREGITUPKT', 'EARBEZTFOZ', 'MDTOAPNTNA', 'ZHLEMURMLW', 'OUEASEAEVI',
    ]);
    expect(result.placements.map((p) => [p.word, p.start.row, p.start.col, p.direction])).toEqual([
      ['TIGER', 5, 5, 'W'],
      ['ZEBRA', 6, 5, 'W'],
      ['OTTER', 4, 7, 'NW'],
      ['PANDA', 5, 7, 'NW'],
      ['KOALA', 5, 8, 'N'],
      ['LEMUR', 8, 2, 'E'],
    ]);
  });

  it('is deterministic for number and string seeds', () => {
    expectDeterministic((seed) => generateWordSearch(base(seed)), 42);
    expectDeterministic(() => generateWordSearch(base('my-book/puzzle-7')), 0);
  });

  it('gives different grids for different seeds', () => {
    const a = generateWordSearch(base(1)).grid;
    expect(generateWordSearch(base(2)).grid).not.toEqual(a);
    expect(generateWordSearch(base('1')).grid).not.toEqual(a);
  });

  it('regenerates the same puzzle from the returned seed and settings', () => {
    const first = generateWordSearch({ ...base('regen'), filler: 'wordLetters', rows: 12, cols: 18 });
    const again = generateWordSearch({ ...first.settings, seed: first.seed });
    expect(again).toEqual(first);
  });

  it('returns the seed and resolved settings', () => {
    const result = generateWordSearch({
      words: ['Tiger', ' Ice Cream ', 'Zebra'],
      size: 10,
      directions: ['S', 'E', 'S'],
      seed: 'abc',
    });
    expect(result.seed).toBe('abc');
    expect(result.settings).toEqual({
      words: ['Tiger', 'Ice Cream', 'Zebra'],
      rows: 10,
      cols: 10,
      directions: ['E', 'S'],
      allowOverlap: true,
      filler: 'frequency',
      maxAttempts: 50_000,
    });
    expect(result.placements.map((p) => [p.word, p.display])).toEqual([
      ['TIGER', 'Tiger'],
      ['ICECREAM', 'Ice Cream'],
      ['ZEBRA', 'Zebra'],
    ]);
  });

  it('does not depend on the order directions are listed in', () => {
    const a = generateWordSearch({ ...base(5), directions: ['E', 'S', 'SE'] });
    const b = generateWordSearch({ ...base(5), directions: ['SE', 'E', 'S'] });
    expect(b).toEqual(a);
  });

  it('supports non-square grids', () => {
    forEachSeed(20, (seed) => {
      const result = generateWordSearch({
        words: pickWords(seed, 12, 12),
        rows: 12,
        cols: 20,
        directions: wordSearchPresets.hard.directions,
        seed,
      });
      expect(result.grid).toHaveLength(12);
      expectValidPuzzle(result);
    });
  });

  it('never shares cells when allowOverlap is false', () => {
    forEachSeed(30, (seed) => {
      const result = generateWordSearch({ ...base(seed), allowOverlap: false });
      const cells = result.placements.flatMap((p) => p.cells.map((c) => `${c.row},${c.col}`));
      expect(new Set(cells).size).toBe(cells.length);
      expectValidPuzzle(result);
    });
  });

  it('shares cells only between crossing words when allowOverlap is true', () => {
    let shared = 0;
    forEachSeed(30, (seed) => {
      const { placements } = generateWordSearch(base(seed));
      const owners = new Map<string, number[]>();
      for (const p of placements) {
        for (const c of p.cells) {
          const key = `${c.row},${c.col}`;
          owners.set(key, [...(owners.get(key) ?? []), DIRECTION_AXIS[p.direction]]);
        }
      }
      for (const axes of owners.values()) {
        if (axes.length < 2) continue;
        shared++;
        expect(new Set(axes).size, 'collinear overlap').toBe(axes.length);
      }
    });
    expect(shared).toBeGreaterThan(0);
  });

  it('never overlaps words along the same line', () => {
    // With only E allowed, any shared cell would be a same-line overlap (e.g. TIGER
    // running on into RABBIT), which would hide one word inside another's run.
    const words = ['Tiger', 'Rabbit', 'Tapir', 'Robin', 'Toucan', 'Newt', 'Turtle', 'Egret'];
    forEachSeed(50, (seed) => {
      const result = generateWordSearch({ words, size: 10, directions: ['E'], seed });
      const cells = result.placements.flatMap((p) => p.cells.map((c) => `${c.row},${c.col}`));
      expect(new Set(cells).size).toBe(cells.length);
    });
  });

  it('biases filler toward the word letters with filler: wordLetters', () => {
    const words = ['Jazz', 'Quiz', 'Fizz', 'Zigzag', 'Jukebox', 'Waltz', 'Zephyr', 'Buzzard'];
    const fillerZ = (filler: 'frequency' | 'wordLetters') => {
      let z = 0;
      forEachSeed(10, (seed) => {
        const r = generateWordSearch({ words, size: 12, directions: ['E', 'S'], filler, seed });
        const used = new Set(r.placements.flatMap((p) => p.cells.map((c) => `${c.row},${c.col}`)));
        r.grid.forEach((row, i) =>
          row.forEach((ch, j) => {
            if (ch === 'Z' && !used.has(`${i},${j}`)) z++;
          }),
        );
      });
      return z;
    };
    expect(fillerZ('wordLetters')).toBeGreaterThan(fillerZ('frequency') * 10);
  });

  it('keeps every word unique in all 8 directions even when only E and S are allowed', () => {
    // Short words over a word-letter filler make accidental copies likely.
    forEachSeed(40, (seed) => {
      const result = generateWordSearch({
        words: ['Ant', 'Bee', 'Eel', 'Elk', 'Emu', 'Gnu', 'Owl', 'Yak', 'Ram', 'Hen', 'Cod'],
        size: 10,
        directions: ['E', 'S'],
        filler: 'wordLetters',
        seed,
      });
      expectValidPuzzle(result);
    });
  });

  describe('validation', () => {
    const opts = (over: Partial<WordSearchOptions>): WordSearchOptions => ({
      words: ['Tiger', 'Zebra'],
      size: 10,
      directions: ['E', 'S'],
      seed: 1,
      ...over,
    });

    it('rejects grid sizes outside 10–25 and non-integers', () => {
      expect(() => generateWordSearch(opts({ size: 9 }))).toThrow(/10 to 25.*9/);
      expect(() => generateWordSearch(opts({ size: 26 }))).toThrow(/10 to 25.*26/);
      expect(() => generateWordSearch(opts({ size: 12.5 }))).toThrow(/12\.5/);
      expect(() => generateWordSearch(opts({ size: undefined }))).toThrow(/size/);
      expect(() => generateWordSearch(opts({ size: undefined, rows: 12 }))).toThrow(/cols/);
      expect(() => generateWordSearch(opts({ cols: 30 }))).toThrow(/30/);
    });

    it('rejects empty or unknown directions', () => {
      expect(() => generateWordSearch(opts({ directions: [] }))).toThrow(/at least one direction/);
      // @ts-expect-error: testing a bad value from untyped callers
      expect(() => generateWordSearch(opts({ directions: ['E', 'UP'] }))).toThrow(/"UP"/);
    });

    it('rejects a bad maxAttempts or filler', () => {
      expect(() => generateWordSearch(opts({ maxAttempts: 0 }))).toThrow(/maxAttempts/);
      // @ts-expect-error: testing a bad value from untyped callers
      expect(() => generateWordSearch(opts({ filler: 'random' }))).toThrow(/"random"/);
    });

    it('rejects words longer than the grid in the allowed directions', () => {
      expect(() => generateWordSearch(opts({ words: ['Hippopotamuses'] }))).toThrow(
        /"Hippopotamuses".*14 letters.*10×10/,
      );
      const long = { words: ['Rhinoceroses'], rows: 10, cols: 20, size: undefined };
      expect(() => generateWordSearch(opts({ ...long, directions: ['S'] }))).toThrow(/Rhinoceroses/);
      expect(() => generateWordSearch(opts({ ...long, directions: ['E'] }))).not.toThrow();
    });

    it('passes normalization errors through', () => {
      expect(() => generateWordSearch(opts({ words: ['Tiger', 'Ox'] }))).toThrow(/"Ox"/);
      expect(() => generateWordSearch(opts({ words: ['Tiger', 'TIGER'] }))).toThrow(/same/);
    });

    it('rejects a listed word that contains a blocked word, naming it', () => {
      expect(() => generateWordSearch(opts({ words: ['Tiger', 'Bullshit'] }))).toThrow(
        /"Bullshit"/,
      );
      expect(() =>
        generateWordSearch(opts({ words: ['Grapefruit'], blocklist: ['rape'] })),
      ).toThrow(/"Grapefruit".*"RAPE"/);
    });

    it('returns warnings for contained words and palindromes', () => {
      const { warnings } = generateWordSearch(opts({ words: ['Cat', 'Cats', 'Kayak'] }));
      expect(warnings).toHaveLength(2);
    });
  });

  it('allows a contained word to also appear inside its longer word', () => {
    forEachSeed(20, (seed) => {
      const result = generateWordSearch({
        words: ['Cat', 'Cats', 'Tiger', 'Zebra', 'Otter'],
        size: 10,
        directions: ['E', 'S'],
        seed,
      });
      expect(verifyWordSearch(result)).toEqual({ ok: true, problems: [] });
      const cat = findOccurrences(result.grid, 'CAT');
      expect(cat).toHaveLength(2);
    });
  });

  it('throws a clear error when the words cannot fit', () => {
    const words = POOL.filter((w) => w.length >= 6).slice(0, 40);
    expect(words).toHaveLength(40);
    let message = '';
    try {
      generateWordSearch({ words, size: 10, directions: ['E', 'S'], seed: 1 });
    } catch (err) {
      message = (err as Error).message;
    }
    expect(message).toMatch(/^Could not fit every word in a 10×10 grid/);
    expect(message).toMatch(/larger grid or fewer words/);
    const named = /did not fit: ([^.]+)\./.exec(message)?.[1].split(', ') ?? [];
    expect(named.length).toBeGreaterThan(0);
    for (const word of named) expect(words).toContain(word);
  });

  describe('blocklist', () => {
    // Very common English trigrams: random filler trips over these constantly.
    const TRIGRAMS = [
      'THE', 'AND', 'ING', 'ION', 'ENT', 'HER', 'FOR', 'THA', 'NTH', 'INT', 'ERE', 'TIO',
      'TER', 'EST', 'ERS', 'ATI', 'HAT', 'ATE', 'ALL', 'ETH', 'HES', 'VER', 'HIS', 'OFT',
      'ITH', 'RES', 'ONT', 'EAR', 'OUR', 'ARE',
    ];
    const words = ['Wolf', 'Bison', 'Duck', 'Lynx', 'Mole', 'Crab', 'Frog', 'Toad', 'Swan', 'Hawk'];

    it('refills until a tiny grid is clean of an aggressive blocklist', () => {
      let changed = 0;
      forEachSeed(30, (seed) => {
        const options = { words, size: 10, directions: wordSearchPresets.hard.directions, seed };
        const result = generateWordSearch({ ...options, blocklist: TRIGRAMS });
        expectValidPuzzle(result, TRIGRAMS);
        const unfiltered = generateWordSearch({ ...options, blocklist: [] });
        if (JSON.stringify(result.grid) !== JSON.stringify(unfiltered.grid)) changed++;
      });
      // The blocklist really did trip: most grids differ from the unfiltered ones.
      expect(changed).toBeGreaterThan(20);
    });

    it('throws clearly when the refill cap is hit', () => {
      // Every letter pair except ZZ is blocked, so only an all-Z filler would pass.
      const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
      const pairs = [...letters].flatMap((a) => [...letters].map((b) => a + b));
      const blocklist = pairs.filter((p) => p !== 'ZZ');
      expect(() =>
        generateWordSearch({ words: ['Zzzz'], size: 10, directions: ['E'], seed: 1, blocklist }),
      ).toThrow(/blocked word.*refills/);
    });

    it('records a custom blocklist in the settings', () => {
      const result = generateWordSearch({ ...base(3), blocklist: ['xyz'] });
      expect(result.settings.blocklist).toEqual(['XYZ']);
      expect(generateWordSearch(base(3)).settings).not.toHaveProperty('blocklist');
    });
  });

  it('makes 100 puzzles of 15×15 with 20 words quickly', () => {
    const started = performance.now();
    forEachSeed(100, (seed) => {
      generateWordSearch({
        words: pickWords(seed, 15, 20),
        size: 15,
        directions: wordSearchPresets.hard.directions,
        filler: 'wordLetters',
        seed,
      });
    });
    const ms = performance.now() - started;
    console.log(`word search: 100 puzzles (15×15, 20 words) in ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThan(15_000);
  });
});

describe('wordSearchPresets', () => {
  it('step up from E and S to diagonals to all 8 directions', () => {
    expect(wordSearchPresets.easy.directions).toEqual(['E', 'S']);
    expect(wordSearchPresets.medium.directions).toEqual(['E', 'S', 'SE', 'NE']);
    expect(wordSearchPresets.hard.directions).toEqual([...DIRECTIONS]);
  });

  it('suggest sensible size and word-count ranges', () => {
    for (const d of DIFFICULTIES) {
      const { size, wordCount } = wordSearchPresets[d];
      expect(size.min).toBeGreaterThanOrEqual(10);
      expect(size.max).toBeLessThanOrEqual(25);
      expect(size.min).toBeLessThanOrEqual(size.max);
      expect(wordCount.min).toBeLessThanOrEqual(wordCount.max);
    }
  });
});
