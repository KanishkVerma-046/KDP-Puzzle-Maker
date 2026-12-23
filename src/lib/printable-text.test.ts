import { describe, expect, it } from 'vitest';
import { characterProblem, printedTitle, shortQuote, unprintable } from './printable-text';

describe('unprintable', () => {
  it('names each character the PDF fonts have no glyph for, once, keeping emoji whole', () => {
    expect(unprintable('日本 日', false)).toEqual(['日', '本']);
    expect(unprintable('🎃 Fun ❤️', false)).toEqual(['🎃', '❤️']);
    expect(unprintable('Тест', false)).toEqual(['Т', 'е', 'с', 'т']);
  });
  it('allows what the fonts draw, and knows large print has fewer letters', () => {
    expect(unprintable('Café “£5” – Łódź…', false)).toEqual([]);
    expect(unprintable('Ĉu', false)).toEqual([]);
    expect(unprintable('Ĉu', true)).toEqual(['Ĉ']);
  });
  it('words the problem, and says so for a character you cannot see', () => {
    expect(characterProblem('The title', 'Fun', false)).toBeNull();
    expect(characterProblem('The title', '日本', false)).toBe('The title has “日” and “本”, which the PDF’s fonts can’t print. Use Latin letters, digits and common punctuation.');
    expect(characterProblem('The title', 'a​b', false)).toContain('a character you can’t see');
    expect(characterProblem('The title', 'абвгдежз', false)).toContain('“а”, “б”, “в”, “г”, “д” and more');
  });
  it('drops an unprintable title from anything that measures it', () => {
    expect(printedTitle('Fun', false)).toBe('Fun');
    expect(printedTitle('🎃', false)).toBe('');
  });
});

describe('shortQuote', () => {
  it('keeps short words and cuts long ones at 40 characters', () => {
    expect(shortQuote('Elephant')).toBe('Elephant');
    expect(shortQuote('a'.repeat(40))).toBe('a'.repeat(40));
    expect(shortQuote('a'.repeat(100_000))).toBe(`${'a'.repeat(40)}…`);
    expect(shortQuote('🎃'.repeat(50))).toBe(`${'🎃'.repeat(40)}…`);
  });
});
