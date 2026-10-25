import { describe, expect, it } from 'vitest';
import { normalizeWord, normalizeWords } from './normalize';

describe('normalizeWord()', () => {
  it('uppercases and strips spaces, hyphens and apostrophes, keeping the display form', () => {
    expect(normalizeWord('Ice Cream')).toEqual({
      word: 'ICECREAM',
      display: 'Ice Cream',
      folded: false,
    });
    expect(normalizeWord("Jack-o'-lantern")).toEqual({
      word: 'JACKOLANTERN',
      display: "Jack-o'-lantern",
      folded: false,
    });
    expect(normalizeWord('  Rock’n’roll ')).toEqual({
      word: 'ROCKNROLL',
      display: 'Rock’n’roll',
      folded: false,
    });
  });

  it('folds accented letters to A–Z, keeping the display form', () => {
    expect(normalizeWord('Café')).toEqual({ word: 'CAFE', display: 'Café', folded: true });
    expect(normalizeWord('Crème brûlée').word).toBe('CREMEBRULEE');
    expect(normalizeWord('Jalapeño').word).toBe('JALAPENO');
    expect(normalizeWord('Ångström').word).toBe('ANGSTROM');
    // Precomposed and combining-mark forms fold the same way.
    expect(normalizeWord('Café')).toEqual({ word: 'CAFE', display: 'Café', folded: true });
  });

  it('folds letters NFD does not split: ß, Æ, Œ, Ø, Ł', () => {
    expect(normalizeWord('Straße').word).toBe('STRASSE');
    expect(normalizeWord('Æsir').word).toBe('AESIR');
    expect(normalizeWord('encyclopædia').word).toBe('ENCYCLOPAEDIA');
    expect(normalizeWord('Œuvre').word).toBe('OEUVRE');
    expect(normalizeWord('cœur').word).toBe('COEUR');
    expect(normalizeWord('Søren').word).toBe('SOREN');
    expect(normalizeWord('ØRESUND').word).toBe('ORESUND');
    expect(normalizeWord('Łódź').word).toBe('LODZ');
  });

  it('rejects anything left that is not A–Z after folding, naming the word', () => {
    expect(() => normalizeWord('R2D2')).toThrow(/"R2D2"/);
    expect(() => normalizeWord('Salt & Pepper')).toThrow(/"Salt & Pepper"/);
    expect(() => normalizeWord('Привет')).toThrow(/"Привет".*A–Z/);
    expect(() => normalizeWord('猫猫猫')).toThrow(/"猫猫猫"/);
  });

  it('rejects words shorter than 3 letters', () => {
    expect(() => normalizeWord('Ox')).toThrow(/"Ox".*at least 3 letters/);
    expect(() => normalizeWord("O'K")).toThrow(/"O'K"/);
  });

  it('rejects empty words', () => {
    expect(() => normalizeWord('')).toThrow(/empty/);
    expect(() => normalizeWord('  - ')).toThrow(/empty/);
  });
});

describe('normalizeWords()', () => {
  it('keeps the input order', () => {
    const { words } = normalizeWords(['Tiger', 'Ice Cream']);
    expect(words).toEqual([
      { word: 'TIGER', display: 'Tiger', folded: false },
      { word: 'ICECREAM', display: 'Ice Cream', folded: false },
    ]);
  });

  it('rejects an empty list', () => {
    expect(() => normalizeWords([])).toThrow(/at least one word/);
  });

  it('rejects duplicates once normalized, naming both forms', () => {
    expect(() => normalizeWords(['Ice Cream', 'Tiger', 'ice-cream'])).toThrow(
      /"Ice Cream".*"ice-cream"/,
    );
  });

  it('warns when one word is contained in another', () => {
    const { warnings } = normalizeWords(['Cat', 'Cats', 'Tiger']);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/"Cat".*"Cats"/);
  });

  it('warns when a word is contained backwards in another', () => {
    const { warnings } = normalizeWords(['Tac', 'Cats']);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/"Tac".*backwards.*"Cats"/);
  });

  it('warns about palindromes', () => {
    const { warnings } = normalizeWords(['Level', 'Tiger', 'Race car']);
    expect(warnings).toHaveLength(2);
    expect(warnings[0]).toMatch(/"Level"/);
    expect(warnings[1]).toMatch(/"Race car"/);
  });

  it('rejects words that are the same once accents are folded', () => {
    expect(() => normalizeWords(['Cafe', 'Café'])).toThrow(/"Cafe".*"Café"/);
  });

  it('warns once per folded word, showing the grid form', () => {
    const { warnings } = normalizeWords(['Café', 'Tiger', 'Straße']);
    expect(warnings).toEqual([
      '"Café" is placed in the grid as CAFE (accents removed).',
      '"Straße" is placed in the grid as STRASSE (accents removed).',
    ]);
  });

  it('returns no warnings for a clean list', () => {
    expect(normalizeWords(['Tiger', 'Zebra', 'Otter']).warnings).toEqual([]);
  });
});
