import { describe, expect, it } from 'vitest';
import { expectDeterministic, forEachSeed } from '../__tests__/helpers';
import { CrosswordError, generateCrossword } from './generate';
import { MAX_CROSSWORD_SIDE } from './limits';
import { verifyCrossword } from './verify';

const WORDS = ['Seedling', 'Trowel', 'Compost', 'Hedge', 'Petal', 'Roots', 'Rake', 'Sprout', 'Blossom', 'Earthworm', 'Orchard', 'Watering can'];

describe('generateCrossword', () => {
  it('makes a verified grid for every seed, with every word placed or named', () => {
    forEachSeed(100, (seed) => {
      const result = generateCrossword({ words: WORDS, seed });
      expect(verifyCrossword(result)).toEqual({ ok: true, problems: [] });
      expect(result.entries.length + result.unplaced.length).toBe(WORDS.length);
      expect(result.entries.length).toBeGreaterThanOrEqual(10);
      expect(Math.max(result.rows.length, result.rows[0]!.length)).toBeLessThanOrEqual(MAX_CROSSWORD_SIDE);
    });
  });

  it('is the same for the same seed', () => {
    expectDeterministic((seed) => generateCrossword({ words: WORDS, seed }), 7);
  });

  it('keeps its output (golden)', () => {
    const result = generateCrossword({ words: ['Cat', 'Tiger', 'Goat', 'Otter', 'Rat'], seed: 2026 });
    expect({ rows: result.rows, entries: result.entries.map((e) => `${e.number}${e.direction[0]} ${e.word} ${e.row},${e.col}`) }).toMatchSnapshot();
  });

  it('numbers starting squares row by row', () => {
    const { entries } = generateCrossword({ words: WORDS, seed: 3 });
    const starts = [...entries].sort((a, b) => a.row - b.row || a.col - b.col);
    const numbers = starts.map((e) => e.number);
    expect(numbers).toEqual([...numbers].sort((a, b) => a - b));
    expect(numbers[0]).toBe(1);
    expect(new Set(numbers).size).toBe(Math.max(...numbers));
  });

  it('reports a word that shares no letter, by name', () => {
    const result = generateCrossword({ words: ['Banana', 'Cabana', 'Fizz'.replace('i', 'u'), 'Myrrh'], seed: 1 });
    expect(result.unplaced.map((u) => u.display).sort()).toEqual(['Fuzz', 'Myrrh']);
    expect(verifyCrossword(result).ok).toBe(true);
  });

  it('deals words from a longer list, the count asked for', () => {
    const result = generateCrossword({ words: WORDS, count: 6, deck: { seed: 4, index: 1 }, seed: 9 });
    expect(result.entries.length + result.unplaced.length).toBe(6);
  });

  it('copes with the most and the longest words in good time', () => {
    const long = Array.from({ length: 30 }, (_, i) => 'ABCDEFGHIJKLMNOPQ'.slice(0, 15) + String.fromCharCode(65 + (i % 26)) + (i > 25 ? 'S' : 'E'));
    const started = performance.now();
    const result = generateCrossword({ words: long, seed: 1 });
    expect(performance.now() - started).toBeLessThan(4000);
    expect(verifyCrossword(result).ok).toBe(true);
  });

  it('refuses words it can’t use', () => {
    for (const words of [['Cat', 'Cat'], ['ab', 'Cat'], ['A'.repeat(18), 'Cat'], []]) expect(() => generateCrossword({ words, seed: 1 })).toThrow(CrosswordError);
  });
});

describe('verifyCrossword', () => {
  const good = () => generateCrossword({ words: WORDS, seed: 5 });
  it('fails a changed letter, an unlisted run, a wrong number and a lost word', () => {
    const changed = good();
    changed.rows = changed.rows.map((r) => r.replace(/[A-Z]/, 'Q'));
    expect(verifyCrossword(changed).ok).toBe(false);
    const lost = good();
    lost.entries.pop();
    expect(verifyCrossword(lost).ok).toBe(false);
    const numbered = good();
    numbered.entries[0]!.number += 1;
    expect(verifyCrossword(numbered).ok).toBe(false);
    const named = good();
    named.unplaced.push(named.entries[0]!);
    expect(verifyCrossword(named).ok).toBe(false);
  });
});
