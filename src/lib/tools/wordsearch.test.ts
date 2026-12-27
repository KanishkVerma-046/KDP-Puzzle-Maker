import { describe, expect, it } from 'vitest';
import { deriveSeed, generateWordSearch, wordSearchPresets } from '@lib/puzzles';
import {
  checkWordList,
  describeEngineError,
  freeCells,
  messageCount,
  messageProblem,
  messageWarnings,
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
  themeGridLimit,
  themeWords,
  WORD_SEARCH_DEFAULTS,
  wordSearchJobItem,
  wordSearchSearch,
  wordSearchSummary,
  type WordSearchMakerSettings,
} from './wordsearch';
import { loadWordLists } from '@lib/wordlists/catalog';
import { runJobNow } from '@lib/workers/run-now';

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
      message: '',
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

describe('themes with more words than fit (F-020)', () => {
  const themes = loadWordLists();
  const seeds = [1, 7, 42, 1225, 2026, 3101];
  const settingsFor = (theme: string, patch: Partial<WordSearchMakerSettings> = {}): WordSearchMakerSettings => ({ ...WORD_SEARCH_DEFAULTS, theme, ...patch });
  // Through the worker's own job runner, as the page makes it (a blocked filler is reseeded).
  const made = async (s: WordSearchMakerSettings, words: readonly string[]) => {
    const [item] = await runJobNow({ jobId: 'theme', bookSeed: s.seed, items: [wordSearchJobItem(s, themeWords(words, s.size))] });
    if (item?.type !== 'item' || item.kind !== 'wordsearch') throw new Error(item?.type === 'item-error' ? item.message : 'no puzzle');
    return item.result;
  };

  it.each(themes.map((t) => [t.id, t] as const))('%s: makes a puzzle at the default size on every level, from most of its words or 18', async (id, list) => {
    for (const level of ['easy', 'medium', 'hard'] as const) {
      for (const seed of seeds) {
        const result = await made(settingsFor(id, { ...settingsForLevel(level), seed, title: list.title }), list.words);
        expect(result.placements.length, `${level} ${seed}`).toBeGreaterThanOrEqual(Math.min(list.words.length, 18));
        for (const p of result.placements) expect(list.words).toContain(p.display);
      }
    }
  });

  it.each(themes.map((t) => [t.id, t] as const))('%s: makes a large-print puzzle on Letter at the largest size up to 15', async (id, list) => {
    const page = { pageSize: 'letter', largePrint: true, title: list.title, answerPage: true, credit: null } as const;
    const limit = themeGridLimit(page, list.words);
    expect(limit).not.toBeNull();
    const size = Math.min(15, limit!);
    for (const seed of seeds) {
      const result = await made(settingsFor(id, { largePrint: true, size, seed, title: list.title }), list.words);
      const bank = result.placements.map((p) => p.display);
      expect(gridLimit({ ...page, words: bank })).toBeGreaterThanOrEqual(size);
    }
  });

  // Seeds where 12 words can't be placed on these grids (so the puzzle takes 10 or 8), a few of each case.
  const CRAMPED_SEEDS: Record<string, number[]> = {
    'christmas 10 easy': [23, 27, 33, 36],
    'christmas 10 medium': [23, 24, 30, 33, 36],
    'nostalgia 10 easy': [1, 2, 4, 5, 6, 7],
    'nostalgia 10 medium': [1, 2, 3, 4, 5, 6],
    'nostalgia 11 easy': [3, 5, 6, 9, 12, 15],
    'nostalgia 11 medium': [1, 5, 9, 12, 16, 18],
    'sports 10 easy': [2, 3, 5, 8, 14, 21],
    'sports 10 medium': [3, 31, 32],
    'thanksgiving 10 easy': [3, 5, 9, 11, 19, 20],
    'thanksgiving 10 medium': [3, 7, 11, 20, 27, 32],
    'travel 10 easy': [5, 24],
    'travel 10 medium': [4, 11],
    'winter-holidays 10 easy': [2, 5, 33, 38, 40],
    'winter-holidays 10 medium': [2, 5],
  };

  it.each(themes.map((t) => [t.id, t] as const))('%s: makes a puzzle on the smallest grids, down to 8 words if it must', async (id, list) => {
    for (const size of [10, 11]) {
      for (const level of ['easy', 'medium'] as const) {
        // The job item doesn't depend on the seed: made once, as working out its counts is the slow part.
        const s = settingsFor(id, { ...settingsForLevel(level), size, title: list.title });
        const item = wordSearchJobItem(s, themeWords(list.words, size));
        for (const seed of new Set([1, 2, 3, 4, ...(CRAMPED_SEEDS[`${id} ${size} ${level}`] ?? [])])) {
          const [made] = await runJobNow({ jobId: 'small', bookSeed: seed, items: [item] });
          if (made?.type !== 'item' || made.kind !== 'wordsearch') throw new Error(`${size} ${level} ${seed}: ${made?.type === 'item-error' ? made.message : 'no puzzle'}`);
          expect(made.result.placements.length, `${size} ${level} ${seed}`).toBeGreaterThanOrEqual(8);
        }
      }
    }
  }, 60_000);

  it('makes nostalgia in large print on 5 × 8, where 10 × 10 is the largest grid', async () => {
    const list = themes.find((t) => t.id === 'nostalgia')!;
    const page = { pageSize: '5x8', largePrint: true, title: list.title, answerPage: true, credit: null } as const;
    expect(themeGridLimit(page, list.words)).toBe(10);
    for (let seed = 1; seed <= 100; seed++) {
      const result = await made(settingsFor(list.id, { pageSize: '5x8', largePrint: true, size: 10, seed, title: list.title }), list.words);
      expect(gridLimit({ ...page, words: result.placements.map((p) => p.display) })).toBeGreaterThanOrEqual(10);
    }
  }, 60_000);

  it('gives the same puzzle as the whole list wherever the whole list could be made before', async () => {
    const before = async (s: WordSearchMakerSettings, words: readonly string[]) => {
      const options = { words: [...words], size: s.size, directions: [...s.directions], filler: s.filler };
      const [item] = await runJobNow({ jobId: 'before', bookSeed: s.seed, items: [{ kind: 'wordsearch', label: PUZZLE_LABEL, options }] });
      if (item?.type !== 'item' || item.kind !== 'wordsearch') throw new Error('no puzzle');
      return item.result;
    };
    for (const [theme, size] of [['animals', 15], ['christmas', 22], ['nostalgia', 24], ['thanksgiving', 22], ['garden', 14]] as const) {
      const list = themes.find((t) => t.id === theme)!;
      const s = settingsFor(theme, { size, title: list.title });
      expect(await made(s, list.words)).toEqual(await before(s, list.words));
    }
  });

  it('leaves your own words alone: all of them, or a message', () => {
    const s = { ...WORD_SEARCH_DEFAULTS, theme: null };
    expect(wordSearchJobItem(s, ['Cat', 'Dog', 'Horse']).options).toEqual({ words: ['Cat', 'Dog', 'Horse'], size: 15, directions: s.directions, filler: s.filler });
  });

  it('keeps the whole list’s size limit for a list the default grid takes, so those puzzles don’t change', () => {
    const page = { pageSize: '6x9', largePrint: true, title: 'Animals', answerPage: true, credit: null } as const;
    const animals = themes.find((t) => t.id === 'animals')!.words;
    expect(themeGridLimit(page, animals)).toBe(gridLimit({ ...page, words: animals }));
    const christmas = themes.find((t) => t.id === 'christmas')!.words;
    expect(gridLimit({ ...page, pageSize: 'letter', words: christmas })).toBe(14);
    expect(themeGridLimit({ ...page, pageSize: 'letter' }, christmas)).toBeGreaterThanOrEqual(15);
  });

  it('keeps only the theme words short enough for the grid', () => {
    expect(themeWords(['Turkey', 'Mashed Potatoes', 'Pie pie'], 10)).toEqual(['Turkey', 'Pie pie']);
  });
});

describe('hidden message', () => {
  const s = { ...WORD_SEARCH_DEFAULTS, theme: null };
  const words = ['Tiger', 'Zebra', 'Camel'];

  it('leaves the job and the address as they were without one, and never puts it in the address', () => {
    expect('message' in wordSearchJobItem(s, words).options).toBe(false);
    expect('message' in wordSearchJobItem({ ...s, message: '  ' }, words).options).toBe(false);
    expect(wordSearchJobItem({ ...s, message: ' Well done ' }, words).options.message).toBe('Well done');
    expect(wordSearchSearch({ ...s, message: 'Well done' })).toBe(wordSearchSearch(s));
    expect(parse('?message=Hi').message).toBe('');
  });

  it('names what is wrong with the message, without changing the grid', () => {
    expect(messageProblem(s, words)).toBeNull();
    expect(messageProblem({ ...s, message: 'Well done!' }, words)).toBeNull();
    expect(messageProblem({ ...s, message: 'Room 12' }, words)).toBe('The hidden message has “1”. Use letters, spaces and punctuation; digits and symbols can’t go in the grid.');
    expect(messageProblem({ ...s, size: 10, message: 'a'.repeat(101) }, words)).toBe('The hidden message has 101 letters, more than the 100 cells of a 10 × 10 grid. Shorten it.');
    const page = { pageSize: '5x8', largePrint: true, title: s.title, words, answerPage: true, credit: null };
    const size = gridLimit(page)!;
    expect(size).toBeLessThan(25);
    expect(messageProblem({ ...s, size, largePrint: true, pageSize: '5x8' }, words)).toBeNull();
    expect(messageProblem({ ...s, size, largePrint: true, pageSize: '5x8', message: 'word '.repeat(20) }, words)).toMatch(/doesn’t fit the page/);
  });

  it('says how many cells are free when it does not fit', () => {
    expect(describeEngineError('The hidden message has 30 letters, but this 10×10 grid leaves only 18 cells free.', { size: 10 })).toEqual({
      title: 'The hidden message doesn’t fit',
      message: 'It has 30 letters, but this 10 × 10 puzzle leaves at most 18 cells free of words. Shorten it by 12 letters, use a larger grid or fewer words, or press New puzzle for another layout.',
      words: [],
    });
  });

  it('warns about words inside it and counts letters and free cells', () => {
    expect(messageWarnings('Tiger time', words)).toEqual(['“Tiger” also reads inside the hidden message, so solvers may find it there instead.']);
    const result = generateWordSearch({ words, size: 10, directions: ['E'], seed: 1 });
    expect(freeCells(result)).toBe(100 - 15);
    expect(messageCount('Well done!', result)).toBe('8 letters. The puzzle shown leaves 85 cells free of words.');
    expect(wordSearchSummary(generateWordSearch({ words, size: 10, directions: ['E'], seed: 1, message: 'Well done' }))).toMatch(/With a hidden message of 8 letters\.$/);
  });
});

describe('hidden message: blocklist and clashes', () => {
  const s = { ...WORD_SEARCH_DEFAULTS, message: 'I wish it were so' };
  it('refuses a message that spells a blocked word across its words', () => {
    expect(messageProblem(s, ['Tiger'])).toMatch(/“S\*\*T” in “WISH IT” spell a word on the blocklist when read forwards/);
    expect(messageProblem({ ...s, message: 'Class size' }, ['Tiger'])).toBeNull();
  });
  it('warns of a listed word read either way inside the message', () => {
    expect(messageWarnings('Rats again', ['Star', 'Moon'])).toEqual(['“Star” also reads backwards inside the hidden message, so solvers may find it there instead.']);
  });
  it('takes the hyphens and apostrophe it folds', () => {
    expect(messageProblem({ ...s, message: 'ice\u2010cream o\u02bcclock' }, ['Tiger'])).toBeNull();
  });
});
