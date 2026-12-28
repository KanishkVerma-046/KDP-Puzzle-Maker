import { describe, expect, it } from 'vitest';
import { expectDeterministic, forEachSeed } from '../__tests__/helpers';
import { dealWords } from './deal';
import { generateScramble, SCRAMBLE_OUTPUT_VERSION, ScrambleError } from './generate';
import { verifyScramble } from './verify';

const ANIMALS = ['Elephant', 'Giraffe', 'Kangaroo', 'Penguin', 'Dolphin', 'Ice cream', 'Zèbre', 'Tiger', 'Otter', 'Panda', 'Koala', 'Camel'];

describe('generateScramble', () => {
  it('scrambles every word into a different order of the same letters', () => {
    forEachSeed(50, (seed) => {
      const result = generateScramble({ words: ANIMALS, seed });
      expect(result.entries).toHaveLength(ANIMALS.length);
      expect(verifyScramble(result)).toEqual({ ok: true, problems: [] });
      for (const { word, scrambled } of result.entries) {
        expect(scrambled).not.toBe(word);
        expect([...scrambled].sort()).toEqual([...word].sort());
      }
    });
  });

  it('keeps the word as typed for the answer, with the letters A to Z to unscramble', () => {
    const { entries } = generateScramble({ words: ['Ice cream', 'Zèbre'], seed: 1 });
    expect(entries.map((e) => [e.display, e.word]).sort()).toEqual([
      ['Ice cream', 'ICECREAM'],
      ['Zèbre', 'ZEBRE'],
    ]);
  });

  it('is the same for the same seed', () => {
    expectDeterministic((seed) => generateScramble({ words: ANIMALS, seed }), 7);
  });

  it('matches its golden output', () => {
    const result = generateScramble({ words: ANIMALS, count: 4, seed: 2026 });
    expect(result.outputVersion).toBe(SCRAMBLE_OUTPUT_VERSION);
    expect(result.entries.map((e) => `${e.word}:${e.scrambled}`)).toMatchInlineSnapshot(`
      [
        "GIRAFFE:IEFRFGA",
        "OTTER:RTETO",
        "PANDA:ADNAP",
        "ZEBRE:BZERE",
      ]
    `);
  });

  it('never spells another listed word', () => {
    const words = ['LISTEN', 'SILENT', 'TINSEL', 'ENLIST', 'INLETS'];
    forEachSeed(200, (seed) => {
      for (const { scrambled } of generateScramble({ words, seed }).entries) expect(words).not.toContain(scrambled);
    });
  });

  it('takes the one arrangement that is left', () => {
    // AAB: the other orders are ABA (listed) and BAA.
    forEachSeed(20, (seed) => {
      const { entries } = generateScramble({ words: ['AAB', 'ABA', 'CAT'], seed });
      expect(entries.find((e) => e.word === 'AAB')!.scrambled).toBe('BAA');
    });
  });

  it('never spells a blocked word', () => {
    forEachSeed(300, (seed) => {
      for (const { scrambled } of generateScramble({ words: ['SASH', 'SHIP'], seed }).entries) {
        expect(scrambled).not.toMatch(/ASS|SHIT|PISS/);
      }
    });
  });

  it('refuses a word with no other arrangement, by name', () => {
    expect(() => generateScramble({ words: ['cat', 'Eee'], seed: 1 })).toThrow(/"Eee" can’t be scrambled: its letters are all the same/);
    expect(() => generateScramble({ words: ['AAB', 'ABA', 'BAA'], seed: 1 })).toThrow(ScrambleError);
    expect(() => generateScramble({ words: ['AAB', 'ABA', 'BAA'], seed: 1 })).toThrow(/every other order of its letters spells another listed word or a blocked word/);
  });

  it('refuses bad input clearly', () => {
    // Too many orders to list them all: the message claims no more than what was tried.
    expect(() => generateScramble({ words: ['as'.repeat(12)], seed: 1 })).toThrow(/no other order of its letters that could be used was found/);
    expect(() => generateScramble({ words: [], seed: 1 })).toThrow(/at least one word/);
    expect(() => generateScramble({ words: ['cat', 'Cat'], seed: 1 })).toThrow(/same/);
    expect(() => generateScramble({ words: ['cat', 'dog'], count: 3, seed: 1 })).toThrow(/2 words/);
    expect(() => generateScramble({ words: ['a'.repeat(30) + 'b'], seed: 1 })).toThrow(/30 letters/);
    expect(() => generateScramble({ words: ['shitake'], seed: 1 })).toThrow(/blocklist/);
  });

  it('deals one list across puzzles: every word before any repeat, none twice in a puzzle', () => {
    forEachSeed(30, (seed) => {
      const puzzles = [0, 1, 2, 3, 4].map((index) => generateScramble({ words: ANIMALS, count: 5, deck: { seed, index }, seed: seed + index }).entries.map((e) => e.word));
      for (const puzzle of puzzles) expect(new Set(puzzle).size).toBe(5);
      expect(new Set(puzzles.flat().slice(0, 10)).size).toBe(10);
      expect(new Set(puzzles.flat()).size).toBe(12);
    });
    expect(dealWords(['a', 'b', 'c'], 3, 1, 2).sort()).toEqual(['a', 'b', 'c']);
  });

  it('regenerates from its settings', () => {
    const made = generateScramble({ words: ANIMALS, count: 6, deck: { seed: 3, index: 2 }, seed: 9 });
    expect(generateScramble({ ...made.settings, seed: made.seed })).toEqual(made);
  });
});

describe('verifyScramble', () => {
  it('names what is wrong', () => {
    const made = generateScramble({ words: ['CAT', 'DOG'], seed: 1 });
    const broken = { ...made, entries: made.entries.map((e, i) => (i === 0 ? { ...e, scrambled: e.word } : { ...e, scrambled: 'XYZ' })) };
    expect(verifyScramble(broken).problems.join(' ')).toMatch(/not scrambled.*not the letters/s);
    expect(verifyScramble({ ...made, entries: [] }).ok).toBe(false);
    expect(verifyScramble(null as never).ok).toBe(false);
  });
});
