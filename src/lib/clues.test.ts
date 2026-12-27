import { describe, expect, it } from 'vitest';
import { CLUE_MAX, checkClues, clueTemplate, missingClues } from './clues';

describe('checkClues', () => {
  const words = ['Ice Cream', 'Tiger', 'Café'];

  it('matches lines to words by name, however they are typed', () => {
    const check = checkClues(words, ['icecream: A cold treat: often vanilla', 'TIGER\tStriped  cat', 'cafe : Where coffee is sold'], false);
    expect(check.errors).toEqual([]);
    expect(check.missing).toEqual([]);
    expect(check.map).toEqual({ ICECREAM: 'A cold treat: often vanilla', TIGER: 'Striped cat', CAFE: 'Where coffee is sold' });
  });

  it('lists every word without a clue, including empty ones', () => {
    const check = checkClues(words, ['Tiger:', 'Café: Coffee place'], false);
    expect(check.missing).toEqual(['Ice Cream', 'Tiger']);
    expect(missingClues(check.missing)).toBe('Add a clue for “Ice Cream” and “Tiger”.');
  });

  it('names lines that are not word: clue, long clues, repeats and unprintable characters', () => {
    const check = checkClues(words, ['just some words', `Tiger: ${'x'.repeat(CLUE_MAX + 1)}`, 'Café: one', 'cafe: two', 'Ice Cream: 日本'], false);
    expect(check.errors.join(' ')).toContain('Clue line 1');
    expect(check.errors.join(' ')).toContain(`${CLUE_MAX + 1} characters`);
    expect(check.errors.join(' ')).toContain('two clues');
    expect(check.errors.join(' ')).toContain('“日”');
  });

  it('reports lines for words that are not listed, without blocking', () => {
    const check = checkClues(['Tiger'], ['Tiger: cat', 'Lion: king'], false);
    expect(check.errors).toEqual([]);
    expect(check.unused).toEqual(['Lion']);
  });

  it('makes a template that keeps the clues already typed', () => {
    expect(clueTemplate(words, ['tiger: Striped cat', 'Lion: king'])).toEqual(['Ice Cream: ', 'Tiger: Striped cat', 'Café: ', 'Lion: king']);
    // Nothing typed is lost: a second clue for a word and a note without a colon stay too.
    expect(clueTemplate(['Tiger'], ['Tiger: one', 'Tiger: two', 'a note', 'Tiger:', ''])).toEqual(['Tiger: one', 'Tiger: two', 'a note']);
  });
});
