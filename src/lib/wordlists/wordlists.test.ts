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

  it('refuses a word inside another word of the list', () => {
    expect(wordListProblems({ ...good, words: ['Snow', 'Snowman', 'Cat'] }, 'pets')).toEqual(['"Snow" is inside "Snowman"; keep one of them']);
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

  const STARTER = ['animals', 'garden', 'kitchen', 'ocean', 'sports', 'weather'];
  const HOLIDAY = ['christmas', 'christmas-kids', 'easter', 'easter-kids', 'st-patricks', 'st-patricks-kids', 'thanksgiving', 'thanksgiving-kids', 'valentines', 'valentines-kids', 'winter-holidays'];
  /** The large print page's themes (T21), for every age. */
  const LARGE_PRINT = ['birds', 'music', 'nostalgia', 'travel'];

  it('has the six starter lists (20–30 words), the holiday lists (25–50, T19) and the large print themes (30–50, T21), none reviewed yet', () => {
    expect(lists.map((l) => l.id).sort()).toEqual([...STARTER, ...HOLIDAY, ...LARGE_PRINT].sort());
    for (const list of lists) {
      const [min, max] = HOLIDAY.includes(list.id) ? [25, 50] : LARGE_PRINT.includes(list.id) ? [30, 50] : [20, 30];
      expect(list.words.length, list.id).toBeGreaterThanOrEqual(min);
      expect(list.words.length, list.id).toBeLessThanOrEqual(max);
      expect(list.reviewed, list.id).toBe(false);
    }
  });

  it('keeps the holiday kids’ lists to short, simple words', () => {
    for (const list of lists.filter((l) => HOLIDAY.includes(l.id) && l.audience === 'kids')) {
      for (const word of list.words) expect(word.replace(/\P{L}/gu, '').length, `${list.id}: ${word}`).toBeLessThanOrEqual(8);
    }
  });

  it('keeps the large print themes to words of at most 12 letters, for every age (T21)', () => {
    for (const list of lists.filter((l) => LARGE_PRINT.includes(l.id))) {
      expect(list.audience, list.id).toBe('all');
      for (const word of list.words) expect(word.replace(/\P{L}/gu, '').length, `${list.id}: ${word}`).toBeLessThanOrEqual(12);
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
        // Long lists are pools: a puzzle takes up to 20 of their words (as the book builder does).
        const result = generateWordSearch({
          words: list.words,
          ...(list.words.length > 20 && { wordCount: 20 }),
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
