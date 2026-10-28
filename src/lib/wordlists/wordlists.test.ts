import { describe, expect, it } from 'vitest';
import { generateWordSearch, wordSearchPresets } from '@lib/puzzles';
import { loadWordLists, wordListIndex } from './catalog';
import { loadWordListWords, WORD_LIST_IDS } from './load';
import { validateWordList, wordListProblems, WORD_LIST_LIMITS } from './validate';

const good = { id: 'pets', title: 'Pets', audience: 'kids', reviewed: false, words: ['Cat', 'Dog', 'Goldfish', 'Hamster'] };

describe('wordListProblems', () => {
  it('accepts a well-formed list', () => {
    expect(wordListProblems(good, 'pets')).toEqual([]);
    expect(validateWordList(good, 'pets')).toEqual(good);
  });

  it('names every problem with the list and the word', () => {
    const problems = wordListProblems(
      {
        id: 'pets',
        title: '',
        audience: 'teens',
        reviewed: 'no',
        words: ['Cat', 'cat', 'Ox', 'Dog2', 'Hippopotamuses!', 'Supercalifragilistic', 'Bitch', 'Ass'],
      },
      'animals',
    );
    expect(problems).toEqual([
      'id "pets" does not match the file name "animals.json"',
      'title must be a non-empty string',
      'audience must be kids, adults or all, got "teens"',
      'reviewed must be true or false',
      '"cat" repeats "Cat" (both are CAT in the grid)',
      '"Ox" has 2 letters; words need 3 to 15',
      '"Dog2" contains "2"; only letters A–Z (accents, spaces, hyphens and apostrophes are fine)',
      '"Hippopotamuses!" contains "!"; only letters A–Z (accents, spaces, hyphens and apostrophes are fine)',
      '"Supercalifragilistic" has 20 letters; words need 3 to 15',
      '"Bitch" is on the blocklist',
      '"Ass" is on the blocklist',
    ]);
  });

  it('rejects a list that is not an object or has no words', () => {
    expect(wordListProblems(null, 'x')).toEqual(['a word list must be a JSON object']);
    expect(wordListProblems({ ...good, words: [] }, 'pets')).toContain('words must be a non-empty array of strings');
    expect(wordListProblems({ ...good, words: ['Cat', 3] }, 'pets')).toContain('words must be a non-empty array of strings');
  });

  it('throws one error listing every problem, naming the file', () => {
    expect(() => validateWordList({ ...good, words: ['Cat', 'cat', 'Ox'] }, 'pets')).toThrow(
      /data\/wordlists\/pets\.json:\n- "cat" repeats "Cat".*\n- "Ox" has 2 letters/s,
    );
  });

  it('allows grid-only blocklist words inside longer words', () => {
    expect(wordListProblems({ ...good, words: ['Glass', 'Grape', 'Class'] }, 'pets')).toEqual([]);
  });

  it('limits words to 3–15 letters', () => {
    expect(WORD_LIST_LIMITS).toEqual({ minLetters: 3, maxLetters: 15 });
  });
});

describe('starter word lists', () => {
  const lists = loadWordLists();

  it('has the six starter lists, each valid, 20–30 words, not yet reviewed', () => {
    expect(lists.map((l) => l.id).sort()).toEqual(['animals', 'garden', 'kitchen', 'ocean', 'sports', 'weather']);
    for (const list of lists) {
      expect(list.words.length, list.id).toBeGreaterThanOrEqual(20);
      expect(list.words.length, list.id).toBeLessThanOrEqual(30);
      expect(list.reviewed, list.id).toBe(false);
    }
  });

  it('indexes the lists by title without their words', () => {
    const index = wordListIndex();
    expect(index.map((l) => l.title)).toEqual([...index.map((l) => l.title)].sort((a, b) => a.localeCompare(b, 'en')));
    for (const info of index) expect(Object.keys(info).sort()).toEqual(['audience', 'count', 'id', 'title']);
  });

  it('knows every list id without loading the lists', () => {
    expect([...WORD_LIST_IDS].sort()).toEqual(lists.map((l) => l.id).sort());
  });

  it('loads one list’s words on demand', async () => {
    expect(await loadWordListWords('ocean')).toEqual(lists.find((l) => l.id === 'ocean')!.words);
    await expect(loadWordListWords('nope')).rejects.toThrow(/No word list "nope"/);
  });

  it('every list makes a puzzle at every difficulty without warnings, at the preset’s largest size', () => {
    for (const list of lists) {
      for (const [difficulty, preset] of Object.entries(wordSearchPresets)) {
        const result = generateWordSearch({
          words: list.words,
          size: Math.max(preset.size.max, 15),
          directions: preset.directions,
          filler: preset.filler,
          seed: 1,
        });
        expect(result.warnings, `${list.id} ${difficulty}`).toEqual([]);
      }
    }
  });
});
