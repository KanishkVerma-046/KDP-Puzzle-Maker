import { describe, expect, it } from 'vitest';
import { generateCrossword } from '@lib/puzzles';
import { checkEntries, CROSSWORD_DEFAULTS, crosswordSearch, fitProblem, parseCrosswordSearch, parseEntries, thinPuzzles } from './crossword';
import { crosswordPages } from './crossword-page';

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

describe('a quoted clue with a line break', () => {
  it('is one line, and a stray quote merges nothing', () => {
    const lines = parseEntries('"Owl","hoots\nat night"\nRule, 12" long\nAnt, small');
    expect(lines.map((l) => [l.word, l.clue, l.line])).toEqual([
      ['Owl', 'hoots at night', 1],
      ['Rule', '12" long', 3],
      ['Ant', 'small', 4],
    ]);
  });
});

describe('a large set', () => {
  const words = Array.from({ length: 30 }, (_, i) => `TA${String.fromCharCode(65 + (i % 26))}ER${'ST'[Math.floor(i / 26)] ?? ''}`);
  const clues = Object.fromEntries(words.map((w) => [w, 'A sweet thing that grows on a plant somewhere far away in the wide world and is picked late on']));
  const results = Array.from({ length: 30 }, (_, i) => generateCrossword({ words, seed: i }));
  const draw = (title: string) => crosswordPages({ results, clues, perPage: 1, largePrint: false, pageSize: 'letter', title, credit: null });
  it('is fitted once: all its pages, and again after a new title, in little time', () => {
    let started = performance.now();
    expect(draw('A').ok).toBe(true);
    expect(performance.now() - started).toBeLessThan(5000);
    started = performance.now();
    draw('Ab');
    expect(performance.now() - started).toBeLessThan(1000);
  }, 120_000);
});

describe('checkEntries', () => {
  it('names every problem', () => {
    const { errors, words } = checkEntries(parseEntries('Cat, pet\ncat, again\nox, short\nDog\nTiger, 😀\n, orphan'), false);
    expect(words).toEqual(['Cat', 'Dog']);
    const all = errors.join(' ');
    for (const part of ['“cat” repeats “Cat”', '“ox” is too short', 'Add a clue for “Dog”', 'The clue for “Tiger”', 'Line 6 has a clue but no word']) expect(all).toContain(part);
  });
});

describe('thinPuzzles', () => {
  it('names a puzzle left with one word', () => {
    const lone = generateCrossword({ words: ['Aaa', 'Bbb', 'Ccc'], seed: 1 });
    expect(thinPuzzles([lone, generateCrossword({ words: ['Cat', 'Tiger', 'Rat'], seed: 1 })])).toEqual([1]);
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
