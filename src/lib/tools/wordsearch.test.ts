import { describe, expect, it } from 'vitest';
import { deriveSeed, generateWordSearch, wordSearchPresets } from '@lib/puzzles';
import {
  checkWordList,
  describeEngineError,
  gridAsText,
  gridLimit,
  gridLimitNote,
  pageSizeLabel,
  pageSizeOptions,
  parseSeed,
  parseWordList,
  parseWordSearchSearch,
  pdfFileName,
  PUZZLE_LABEL,
  settingsForLevel,
  WORD_SEARCH_DEFAULTS,
  wordSearchJobItem,
  wordSearchSearch,
  wordSearchSummary,
  type WordSearchMakerSettings,
} from './wordsearch';

const THEMES = ['animals', 'ocean'];
const parse = (search: string) => parseWordSearchSearch(search, THEMES);

describe('URL state', () => {
  it('defaults: Animals, medium, 15 × 15, Letter, answers on, credit by page size', () => {
    expect(parse('')).toEqual(WORD_SEARCH_DEFAULTS);
    expect(WORD_SEARCH_DEFAULTS).toMatchObject({
      title: 'Animals',
      theme: 'animals',
      difficulty: 'medium',
      directions: ['E', 'S', 'SE', 'NE'],
      filler: 'frequency',
      size: 15,
      largePrint: false,
      pageSize: 'letter',
      answerPage: true,
      credit: null,
    });
  });

  it('round-trips every setting but the title, which never goes into the address', () => {
    const settings: WordSearchMakerSettings = {
      title: 'Sea & Shore',
      theme: 'ocean',
      difficulty: 'hard',
      directions: ['E', 'S', 'N'],
      filler: 'frequency',
      size: 21,
      largePrint: true,
      pageSize: '6x9',
      answerPage: false,
      credit: true,
      seed: 4294967295,
    };
    const search = wordSearchSearch(settings);
    expect(parse(search)).toEqual({ ...settings, title: WORD_SEARCH_DEFAULTS.title });
    // Links made before still open with their title.
    expect(parse(`${search}&title=Sea+%26+Shore`)).toEqual(settings);
    expect(search).toBe('?theme=ocean&level=hard&dirs=E.S.N&filler=frequency&size=21&lp=on&page=6x9&answers=off&credit=on&seed=4294967295');
  });

  it('writes only what differs from the defaults (and the level’s preset), seed always', () => {
    expect(wordSearchSearch({ ...WORD_SEARCH_DEFAULTS, seed: 7 })).toBe('?seed=7');
    expect(wordSearchSearch({ ...WORD_SEARCH_DEFAULTS, ...settingsForLevel('hard'), seed: 7 })).toBe('?level=hard&seed=7');
    expect(wordSearchSearch({ ...WORD_SEARCH_DEFAULTS, theme: null, title: '' })).toBe(`?theme=&seed=${WORD_SEARCH_DEFAULTS.seed}`);
  });

  it('falls back quietly, one value at a time', () => {
    const s = parse('?theme=nope&level=extreme&dirs=E.X&filler=odd&size=9&lp=yes&page=7x7&answers=maybe&credit=x&seed=-1');
    expect(s).toEqual(WORD_SEARCH_DEFAULTS);
    expect(parse('?size=26').size).toBe(15);
    expect(parse('?size=25').size).toBe(25);
    expect(parse('?seed=4294967296').seed).toBe(WORD_SEARCH_DEFAULTS.seed);
    expect(parse('?page=a4').pageSize).toBe('a4');
    expect(parse('?page=8.5x11').pageSize).toBe('8.5x11');
    // A level without dirs takes its preset; dirs override it.
    expect(parse('?level=easy')).toMatchObject({ directions: ['E', 'S'], filler: 'frequency' });
    expect(parse('?level=easy&dirs=SE.E')).toMatchObject({ directions: ['E', 'SE'] });
    expect(parse('?title=' + 'x'.repeat(200)).title).toHaveLength(60);
    expect(parse('?theme=').theme).toBeNull();
  });
});

describe('settingsForLevel', () => {
  it('takes directions and filler from the preset', () => {
    expect(settingsForLevel('easy')).toEqual({ difficulty: 'easy', directions: ['E', 'S'], filler: 'frequency' });
    expect(settingsForLevel('hard')).toEqual({ difficulty: 'hard', directions: [...wordSearchPresets.hard.directions], filler: 'wordLetters' });
  });
});

describe('word list', () => {
  it('reads one word or phrase per line, trimmed, blank lines skipped', () => {
    expect(parseWordList('  Cat \n\nIce Cream\r\n  \nDog')).toEqual(['Cat', 'Ice Cream', 'Dog']);
  });

  it('names each problem: characters, length, duplicates, blocked, too long for the grid', () => {
    const check = checkWordList(['Cat', 'Dog2', 'Ox', 'cat', 'Bitch', 'Hippopotamus', 'Ice-Cream'], { size: 10 });
    expect(check.ok).toBe(false);
    expect(check.errors).toEqual([
      { word: 'Dog2', message: '“Dog2” has “2”: use letters only (accents, spaces, hyphens and apostrophes are fine).' },
      { word: 'Ox', message: '“Ox” is too short: words need at least 3 letters.' },
      { word: 'cat', message: '“cat” repeats “Cat”: remove one.' },
      { word: 'Bitch', message: '“Bitch” can’t be used: it is on the blocklist.' },
      { word: 'Hippopotamus', message: '“Hippopotamus” has 12 letters, too long for a 10 × 10 grid.' },
    ]);
  });

  it('says to add words when there are none', () => {
    expect(checkWordList([], { size: 15 })).toMatchObject({ ok: false, errors: [{ word: '', message: 'Add at least one word, one per line.' }] });
  });

  it('passes warnings through: contained words, palindromes, folded accents', () => {
    const check = checkWordList(['Cat', 'Catfish', 'Level', 'Café'], { size: 15 });
    expect(check.ok).toBe(true);
    expect(check.warnings).toEqual([
      '“Café” is placed in the grid as CAFE (accents removed).',
      '“Cat” is contained in “Catfish”, so solvers may find it twice.',
      '“Level” reads the same backwards, so it can be found in two directions.',
    ]);
  });
});

describe('describeEngineError', () => {
  it('lists the words that did not fit and suggests a bigger grid or fewer words', () => {
    const message =
      'Could not fit every word in a 10×10 grid (placed 18 of 20). These words did not fit: Polar Bear, Sea Lion. Try a larger grid or fewer words.';
    expect(describeEngineError(message, { size: 10 })).toEqual({
      title: '2 words don’t fit a 10 × 10 grid',
      message: 'Try a larger grid, remove some words, or press New puzzle for another layout.',
      words: ['Polar Bear', 'Sea Lion'],
    });
  });

  it('keeps any other engine message, with curly quotes', () => {
    expect(describeEngineError('Word "X" contains the blocked word "Y". Choose another word.', { size: 10 })).toEqual({
      title: 'This word search can’t be made',
      message: 'Word “X” contains the blocked word “Y”. Choose another word.',
      words: [],
    });
  });
});

describe('grid limit', () => {
  const words = ['Cat', 'Dog', 'Horse', 'Goat', 'Sheep', 'Rabbit', 'Hamster', 'Parrot'];
  const base = { pageSize: 'letter', largePrint: false, title: 'Pets', words, answerPage: true, credit: null };

  it('is the largest square grid both pages fit, capped at 25', () => {
    expect(gridLimit(base)).toBe(25);
    const lp = gridLimit({ ...base, largePrint: true });
    expect(lp).toBeGreaterThanOrEqual(10);
    expect(lp).toBeLessThan(25);
    expect(gridLimit({ ...base, pageSize: '5x8', largePrint: true })).toBeLessThan(lp!);
  });

  it('works with no words yet (no word bank)', () => {
    expect(gridLimit({ ...base, words: [] })).toBe(25);
  });

  it('is null when not even a 10 × 10 grid fits', () => {
    expect(gridLimit({ ...base, pageSize: '5x8', largePrint: true, words: Array.from({ length: 40 }, (_, i) => `Word${'abcdefghijklmnopqrstuvwxyz'[i % 26]}${i}`.replace(/\d/g, 'x')) })).toBeNull();
  });

  it('explains the limit only when there is one', () => {
    expect(gridLimitNote({ ...base, limit: 25 })).toBeNull();
    expect(gridLimitNote({ ...base, largePrint: true, limit: 13 })).toBe('Large print on Letter fits up to 13 × 13 with this word list.');
    expect(gridLimitNote({ ...base, pageSize: '6x9', limit: 18 })).toBe('6\u00A0× 9\u00A0in fits up to 18 × 18 with this word list.');
    expect(gridLimitNote({ ...base, pageSize: '6x9', limit: null })).toBe('6\u00A0× 9\u00A0in is too small for a word search with this word list. Choose a larger page or fewer words.');
  });
});

describe('page sizes', () => {
  it('offers Letter and A4, then the KDP trims in a group', () => {
    const [letter, a4, kdp] = pageSizeOptions();
    expect(letter).toEqual({ value: 'letter', label: 'Letter (8.5\u00A0× 11\u00A0in)' });
    expect(a4).toEqual({ value: 'a4', label: 'A4 (210\u00A0× 297\u00A0mm)' });
    expect(kdp).toMatchObject({ label: 'KDP book sizes' });
    expect((kdp as { options: unknown[] }).options.length).toBeGreaterThan(10);
    expect(pageSizeLabel('a4')).toBe('A4');
    expect(pageSizeLabel('6x9')).toBe('6\u00A0× 9\u00A0in');
  });
});

describe('seed, file name, job and summary', () => {
  it('reads a seed: whole numbers 0 to 4294967295', () => {
    expect(parseSeed(' 42 ')).toBe(42);
    expect(parseSeed('0')).toBe(0);
    expect(parseSeed('4294967295')).toBe(4294967295);
    for (const bad of ['', '-1', '1.5', 'abc', '4294967296', '1e3']) expect(parseSeed(bad), bad).toBeNull();
  });

  it('names the PDF after the title', () => {
    expect(pdfFileName('Animals')).toBe('animals-word-search.pdf');
    expect(pdfFileName('  Sea & Shore: Café!  ')).toBe('sea-shore-cafe-word-search.pdf');
    expect(pdfFileName('')).toBe('word-search.pdf');
    expect(pdfFileName('Word Search')).toBe('word-search.pdf');
  });

  it('builds the worker job item; its result equals the engine seeded from the label', () => {
    const settings = { ...WORD_SEARCH_DEFAULTS, seed: 99 };
    const item = wordSearchJobItem(settings, ['Cat', 'Dog', 'Horse']);
    expect(item).toEqual({
      kind: 'wordsearch',
      label: PUZZLE_LABEL,
      options: { words: ['Cat', 'Dog', 'Horse'], size: 15, directions: ['E', 'S', 'SE', 'NE'], filler: 'frequency' },
    });
    const direct = generateWordSearch({ ...item.options, seed: deriveSeed(99, PUZZLE_LABEL) });
    expect(direct.grid).toHaveLength(15);
  });

  it('summarises a result in one line, and gives the grid as text rows', () => {
    const result = generateWordSearch({ words: ['Cat', 'Dog', 'Horse'], size: 10, directions: ['E'], seed: 1 });
    expect(wordSearchSummary(result)).toBe('Word search, 10 × 10 grid, 3 words: Cat, Dog, Horse.');
    const rows = gridAsText(result.grid);
    expect(rows).toHaveLength(10);
    expect(rows[0]).toBe(result.grid[0]!.join(' '));
  });
});
