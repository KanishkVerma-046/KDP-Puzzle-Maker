import { describe, expect, it } from 'vitest';
import { normalizeWord, normalizeWords } from './normalize';

describe('normalizeWord()', () => {
  it('uppercases and strips spaces, hyphens and apostrophes, keeping the display form', () => {
    expect(normalizeWord('Ice Cream')).toEqual({ word: 'ICECREAM', display: 'Ice Cream' });
    expect(normalizeWord("Jack-o'-lantern")).toEqual({
      word: 'JACKOLANTERN',
      display: "Jack-o'-lantern",
    });
    expect(normalizeWord('  Rock’n’roll ')).toEqual({ word: 'ROCKNROLL', display: 'Rock’n’roll' });
  });

  it('rejects anything left that is not A–Z, naming the word', () => {
    expect(() => normalizeWord('Café')).toThrow(/"Café"/);
    expect(() => normalizeWord('R2D2')).toThrow(/"R2D2"/);
    expect(() => normalizeWord('Straße')).toThrow(/"Straße"/);
    expect(() => normalizeWord('Salt & Pepper')).toThrow(/"Salt & Pepper"/);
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
      { word: 'TIGER', display: 'Tiger' },
      { word: 'ICECREAM', display: 'Ice Cream' },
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

  it('returns no warnings for a clean list', () => {
    expect(normalizeWords(['Tiger', 'Zebra', 'Otter']).warnings).toEqual([]);
  });
});
