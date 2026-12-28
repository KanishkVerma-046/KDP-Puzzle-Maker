import { describe, expect, it } from 'vitest';
import { generateCrossword } from '@lib/puzzles';
import { checkEntries, CROSSWORD_DEFAULTS, crosswordSearch, fitProblem, parseCrosswordSearch, parseEntries } from './crossword';

describe('parseEntries', () => {
  it('reads commas, colons, tabs and quoted CSV, and skips a heading', () => {
    const lines = parseEntries('word,clue\nCat, A pet, mostly\nDog: Barks\n"Owl","Hoots, at ""night""",,\n\nAnt\tSmall');
    expect(lines.map((l) => [l.word, l.clue])).toEqual([
      ['Cat', 'A pet, mostly'],
      ['Dog', 'Barks'],
      ['Owl', 'Hoots, at "night"'],
      ['Ant', 'Small'],
    ]);
  });
});

describe('checkEntries', () => {
  it('names every problem', () => {
    const { errors, words } = checkEntries(parseEntries('Cat, pet\ncat, again\nox, short\nDog\nTiger, 😀\n, orphan'), false);
    expect(words).toEqual(['Cat', 'Dog']);
    const all = errors.join(' ');
    for (const part of ['“cat” repeats “Cat”', '“ox” is too short', 'Add a clue for “Dog”', 'The clue for “Tiger”', 'Line 6 has a clue but no word']) expect(all).toContain(part);
  });
});

describe('the address', () => {
  it('holds settings and seed, never typed words or the title', () => {
    const s = { ...CROSSWORD_DEFAULTS, title: 'Secret', words: 8, puzzles: 3, perPage: 2 as const, largePrint: true, pageSize: '6x9' };
    expect(crosswordSearch(s)).not.toContain('Secret');
    expect(parseCrosswordSearch(crosswordSearch(s))).toEqual({ ...s, title: CROSSWORD_DEFAULTS.title });
  });
});

describe('fitProblem', () => {
  const words = ['Cat', 'Tiger', 'Goat', 'Otter', 'Rat', 'Toad'];
  const results = [generateCrossword({ words, seed: 2 })];
  const clues = Object.fromEntries(words.map((w) => [w.toUpperCase(), 'A clue that runs on and on across the page '.repeat(3).trim()]));
  it('names only page settings that do fit', () => {
    const s = { ...CROSSWORD_DEFAULTS, pageSize: '5x8', largePrint: true, title: '' };
    const problem = fitProblem(s, results, clues)!;
    expect(problem).toContain('large print off');
    expect(fitProblem({ ...s, largePrint: false }, results, clues)).toBeNull();
    expect(fitProblem(CROSSWORD_DEFAULTS, results, clues)).toBeNull();
  });
});
