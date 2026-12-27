import { describe, expect, it } from 'vitest';
import { generateWordSearch } from '@lib/puzzles';
import { cluesOn, cluesProblem, makerClues, messageProblem, parseWordSearchSearch, WORD_SEARCH_DEFAULTS, wordSearchJobItem, wordSearchSearch, wordSearchSummary, type WordSearchMakerSettings } from './wordsearch';
import { wordSearchPage } from './wordsearch-page';

const words = ['Tiger', 'Zebra', 'Camel', 'Otter', 'Panda'];
const clues = words.map((w, i) => `${w}: Hint ${i + 1}`).join('\n');
const own: WordSearchMakerSettings = { ...WORD_SEARCH_DEFAULTS, theme: null, size: 12 };

describe('clue mode in the maker', () => {
  it('is off by default, never in the address, and never in the puzzle job', () => {
    expect(cluesOn(WORD_SEARCH_DEFAULTS)).toBe(false);
    const on = { ...own, clues };
    expect(cluesOn(on)).toBe(true);
    expect(wordSearchSearch(on)).toBe(wordSearchSearch(own));
    expect('clues' in parseWordSearchSearch(wordSearchSearch(on), [])).toBe(false);
    expect(wordSearchJobItem(on, words)).toEqual(wordSearchJobItem(own, words));
  });

  it('is only for your own words', () => {
    expect(cluesOn({ ...WORD_SEARCH_DEFAULTS, clues })).toBe(false);
    expect(cluesProblem({ ...WORD_SEARCH_DEFAULTS, clues: '' }, words)).toBeNull();
  });

  it('lists words without a clue', () => {
    expect(cluesProblem({ ...own, clues: 'Tiger: a\nZebra:' }, words)).toBe('Add a clue for “Zebra”, “Camel”, “Otter” and “Panda”.');
    expect(cluesProblem({ ...own, clues }, words)).toBeNull();
  });

  it('refuses clues that don’t fit the page, saying what to change', () => {
    const long = words.map((w) => `${w}: ${'many words of clue '.repeat(7)}`).join('\n');
    const s = { ...own, clues: long, pageSize: '5x8', largePrint: true, size: 10 };
    expect(cluesProblem(s, words)).toMatch(/Shorten the clues/);
    // The message field leaves the fit to the clue check.
    expect(messageProblem({ ...s, message: 'Well done' }, words)).toBeNull();
  });

  it('shows the clues in the preview and in words for screen readers', () => {
    const result = generateWordSearch({ words, size: 12, directions: ['E', 'S'], seed: 5 });
    const map = makerClues({ ...own, clues }, words)!;
    const page = wordSearchPage(result, { pageSize: 'letter', largePrint: false, title: 'T', credit: false, mode: 'puzzle', clues: map });
    if (!page.ok) throw new Error(page.error);
    expect(page.page.texts.filter((t) => t.role === 'word')).toEqual([]);
    expect(page.page.texts.filter((t) => t.role === 'clue').map((t) => t.text).join(' ')).toContain('Hint 3');
    expect(wordSearchSummary(result, { clues: map })).toBe('Word search, 12 × 12 grid, 5 clues: 1. Hint 1; 2. Hint 2; 3. Hint 3; 4. Hint 4; 5. Hint 5.');
    expect(wordSearchSummary(result, { clues: map, answers: true })).toContain('1. Tiger: Hint 1');
    expect(wordSearchSummary(result, { clues: { TIGER: 'x' } })).toContain('1. x; 2. no clue yet; 3. no clue yet');
    // A word added since the clues were typed prints as an empty number, not as a failure.
    const some = wordSearchPage(result, { pageSize: 'letter', largePrint: false, title: 'T', credit: false, mode: 'puzzle', clues: { TIGER: 'x' } });
    expect(some.ok).toBe(true);
  });
});
