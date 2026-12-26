import { describe, expect, it } from 'vitest';
import { applyImport, decodeImport, detectLayout, IMPORT_LIMITS, parseRows, planImport, refitImport, undoBlocked, undoImport, type ImportOptions, type ImportPlan } from './import';
import { BOOK_LIMITS, defaultBookSpec, defaultSection, validateBookSpec, type BookSpec, type WordSearchSectionSpec } from './spec';

const bytes = (s: string) => new TextEncoder().encode(s);
const custom = (list: string[], patch: Partial<WordSearchSectionSpec> = {}): BookSpec => ({
  ...defaultBookSpec(),
  sections: [{ ...defaultSection('wordsearch', 's1'), words: { source: 'custom', list }, ...patch }],
});
const options = (patch: Partial<ImportOptions> = {}): ImportOptions => ({ layout: 'list', target: 's1', mode: 'add', puzzles: 10, ...patch });
const run = (spec: BookSpec, text: string, patch: Partial<ImportOptions> = {}): ImportPlan => {
  const plan = planImport(spec, text, options(patch));
  if (!plan.ok) throw new Error(plan.message);
  return plan;
};
const reasons = (plan: ImportPlan) => plan.skipped.map((s) => `${s.row}: ${s.reason}`);
const listOf = (spec: BookSpec, i = 0) => {
  const words = (spec.sections[i] as WordSearchSectionSpec).words;
  return words.source === 'custom' ? words.list : null;
};

describe('decodeImport', () => {
  it('reads UTF-8, without its byte order mark, composed', () => {
    expect(decodeImport(bytes('\uFEFFcat\r\ncafe\u0301'))).toEqual({ ok: true, text: 'cat\r\ncaf\u00e9' });
  });

  it('says plainly when a file is not UTF-8 text', () => {
    for (const bad of [new Uint8Array([0x63, 0x61, 0x66, 0xe9]), new Uint8Array([0xff, 0xfe, 0x63, 0]), new Uint8Array([0x61, 0, 0x62])]) {
      const result = decodeImport(bad);
      expect(result).toMatchObject({ ok: false });
      expect((result as { message: string }).message).toContain('UTF-8');
    }
    expect((decodeImport(new Uint8Array([0x50, 0x4b, 3, 4])) as { message: string }).message).toContain('.xlsx');
  });

  it('refuses a huge file', () => {
    expect(decodeImport(new Uint8Array(IMPORT_LIMITS.bytes + 1))).toMatchObject({ ok: false, message: expect.stringContaining('too large') });
  });
});

describe('parseRows', () => {
  it('reads quoted fields, doubled quotes, CRLF and a quoted line break', () => {
    expect(parseRows('a,"b,c","d ""e"""\r\n\r\n"f\ng",h\n', ',')).toEqual([['a', 'b,c', 'd "e"'], [''], ['f\ng', 'h']]);
  });

  it('keeps a quote that never closes as text, so later rows survive', () => {
    expect(parseRows('"cat\ndog', ',')).toEqual([['"cat'], ['dog']]);
    expect(parseRows('"cat" food,dog', ',')).toEqual([['"cat" food', 'dog']]);
  });

  it('stays fast on a file full of stray quotes', () => {
    const start = performance.now();
    parseRows('"a\n'.repeat(20_000), ',');
    expect(performance.now() - start).toBeLessThan(2000);
  });
});

describe('detectLayout', () => {
  it('reads a theme,word heading as two columns, anything else as one list', () => {
    expect(detectLayout('theme,word\nZoo,lion')).toBe('themes');
    expect(detectLayout('\n"Title";"Words"\nZoo;lion')).toBe('themes');
    expect(detectLayout('Zoo,lion\nZoo,tiger')).toBe('list');
    expect(detectLayout('word\nlion')).toBe('list');
  });
});

describe('one word list', () => {
  it('takes lines and comma, semicolon or tab separated words', () => {
    const plan = run(custom([]), 'lion, tiger; bear\tice cream\r\n\r\n"zebra"\n', { mode: 'replace' });
    expect(listOf(applyImport(custom([]), plan))).toEqual(['lion', 'tiger', 'bear', 'ice cream', 'zebra']);
    expect(plan.blankRows).toEqual([2]);
    expect(plan.skipped).toEqual([]);
    expect(plan.words).toBe(5);
  });

  it('skips what can’t be used, by row, and says why', () => {
    const long = 'a'.repeat(BOOK_LIMITS.customWordLength + 1);
    const text = ['Word', 'lion', 'Lion', 'ox', 'r2d2', '日本語', 'abcdefghijklmnop', long, 'ice-cream', 'ICE CREAM'].join('\n');
    const plan = run(custom(['tiger']), `${text}\nTIGER`);
    expect(listOf(applyImport(custom(['tiger']), plan))).toEqual(['tiger', 'lion', 'ice-cream']);
    expect(reasons(plan)).toEqual([
      '1: a column heading, not a word',
      '3: the same word as row 2',
      '4: too short: words need at least 3 letters',
      '5: has “2”: letters only (accents, spaces, hyphens and apostrophes are fine)',
      '6: has “日”: letters only (accents, spaces, hyphens and apostrophes are fine)',
      '7: 16 letters, longer than the 15 × 15 grid',
      `8: longer than ${BOOK_LIMITS.customWordLength} characters`,
      '10: the same word as row 9',
      '11: already in the list',
    ]);
    expect(plan.skipped[7]!.text).toBe('ICE CREAM');
  });

  it('adds to the words there, or replaces them, and can be undone', () => {
    const spec = custom(['tiger', 'zebra']);
    const added = applyImport(spec, run(spec, 'lion'));
    expect(listOf(added)).toEqual(['tiger', 'zebra', 'lion']);
    const replaced = run(spec, 'lion', { mode: 'replace' });
    expect(listOf(applyImport(spec, replaced))).toEqual(['lion']);
    expect(replaced.notes.join(' ')).toContain('replaces the 2 words');
    expect(undoImport(applyImport(spec, replaced), spec, applyImport(spec, replaced))).toEqual(spec);
  });

  it('says that a section on theme lists switches to your own list', () => {
    const spec = defaultBookSpec();
    const plan = run(spec, 'lion\ntiger');
    expect(plan.notes.join(' ')).toContain('uses theme lists');
    expect(listOf(applyImport(spec, plan))).toEqual(['lion', 'tiger']);
    expect(undoImport(applyImport(spec, plan), spec, applyImport(spec, plan))).toEqual(spec);
  });

  it('keeps a list within 500 words', () => {
    const words = Array.from({ length: BOOK_LIMITS.customWords + 2 }, (_, i) => `q${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}`);
    const plan = run(custom([]), words.join('\n'));
    expect(plan.words).toBe(BOOK_LIMITS.customWords);
    expect(reasons(plan)).toEqual([
      `501: the list is full (${BOOK_LIMITS.customWords} words)`,
      `502: the list is full (${BOOK_LIMITS.customWords} words)`,
    ]);
  });

  it('makes a new section', () => {
    const spec = defaultBookSpec();
    const plan = run(spec, 'lion\ntiger\nbear\nwolf\nzebra\nmole', { target: 'new', puzzles: 4 });
    const next = applyImport(spec, plan);
    expect(next.sections).toHaveLength(2);
    expect(next.sections[1]).toMatchObject({ id: 's2', type: 'wordsearch', count: 4, wordsPerPuzzle: 6, title: 'Word Search' });
    expect(listOf(next, 0)).toBeNull();
    expect(validateBookSpec(next).issues).toEqual([]);
    expect(undoImport(next, spec, next)).toEqual(spec);
  });
});

describe('themes and words', () => {
  const rows = (theme: string, words: string[]) => words.map((w) => `${theme},${w}`).join('\n');
  const five = ['lion', 'tiger', 'bear', 'wolf', 'zebra'];

  it('makes one section a theme, copying the first word search section', () => {
    const spec = custom(['cat'], { gridSize: 12, wordsPerPuzzle: 5, difficulty: 'hard', title: 'Mine' });
    const plan = run(spec, `theme,word\n${rows('Zoo', five)}\n"Sea, shore",crab\n${rows('"Sea, shore"', five)}`, { layout: 'themes', puzzles: 7 });
    const next = applyImport(spec, plan);
    expect(next.sections.map((s) => s.title)).toEqual(['Mine', 'Zoo', 'Sea, shore']);
    expect(next.sections[1]).toMatchObject({ id: 's2', count: 7, gridSize: 12, wordsPerPuzzle: 5, difficulty: 'hard', words: { source: 'custom', list: five } });
    expect(next.sections[0]).toBe(spec.sections[0]);
    expect(plan.words).toBe(11);
    expect(validateBookSpec(next).issues).toEqual([]);
    expect(undoImport(next, spec, next)).toEqual(spec);
  });

  it('works without a heading, with several words a row, and a column order from the heading', () => {
    const plan = run(defaultBookSpec(), `Zoo,${five.join(',')}`, { layout: 'themes' });
    expect(plan.groups[0]).toEqual({ name: 'Zoo', words: five });
    const swapped = run(defaultBookSpec(), `word;theme;hint\n${five.map((w) => `${w};Zoo;x`).join('\n')}`, { layout: 'themes' });
    expect(swapped.groups[0]).toEqual({ name: 'Zoo', words: five });
    expect(reasons(swapped)).toContain('2: in the “hint” column, which isn’t imported');
  });

  it('skips rows with no theme or word, and themes it can’t take', () => {
    const long = 'T'.repeat(BOOK_LIMITS.sectionTitle + 1);
    const plan = run(defaultBookSpec(), `theme,word\n,lion\nZoo,\nFew,cat\n${long},dogs\n日本,dogs\n${rows('Zoo', five)}`, { layout: 'themes' });
    expect(plan.groups.map((g) => g.name)).toEqual(['Zoo']);
    expect(plan.skipped.map((s) => s.row)).toEqual([2, 3, 4, 5, 6]);
    expect(reasons(plan)[2]).toBe('4: the theme “Few” has only 1 usable word; a section needs at least 5');
  });

  it('matches themes whatever their case, and stops at the most sections a book holds', () => {
    const themes = Array.from({ length: BOOK_LIMITS.sections }, (_, i) => `Theme ${i + 1}`);
    const plan = run(defaultBookSpec(), themes.map((t) => `${t},${five.join(',')}\n${t.toUpperCase()},mole`).join('\n'), { layout: 'themes' });
    expect(plan.groups).toHaveLength(BOOK_LIMITS.sections - 1);
    expect(plan.groups[0]!.words).toHaveLength(6);
    expect(plan.skipped.at(-1)!.reason).toBe(`a book holds ${BOOK_LIMITS.sections} sections, so there is no room for the theme “Theme ${BOOK_LIMITS.sections}”`);
  });

  it('notes a lower words per puzzle for a short theme', () => {
    const plan = run(defaultBookSpec(), rows('Zoo', five), { layout: 'themes' });
    expect(plan.notes.join(' ')).toContain('“Zoo” has 5 words, so its puzzles take 5 words each');
    expect(applyImport(defaultBookSpec(), plan).sections[1]).toMatchObject({ wordsPerPuzzle: 5 });
  });
});

describe('bounds', () => {
  it('refuses too many rows and text that is too long', () => {
    expect(planImport(custom([]), 'cat\n'.repeat(IMPORT_LIMITS.rows + 1), options())).toMatchObject({ ok: false, message: expect.stringContaining('rows') });
    expect(planImport(custom([]), 'a'.repeat(IMPORT_LIMITS.bytes + 1), options())).toMatchObject({ ok: false });
  });

  it('plans nothing for empty text', () => {
    const plan = run(custom([]), '  \n\n');
    expect(plan.words).toBe(0);
    expect(plan.changes).toEqual([]);
  });
});

describe('large input', () => {
  it('refuses more entries than it can show, with a message', () => {
    for (const text of ['1,2,3,4,5,6,7,8\n'.repeat(19_999), 'apple,'.repeat(150_000), '1,'.repeat(200_000)]) {
      for (const layout of ['list', 'themes'] as const) {
        expect(planImport(custom([]), text, options({ layout }))).toMatchObject({ ok: false, message: expect.stringContaining('words') });
      }
    }
  });

  it('handles the most entries it takes, all of them skipped', () => {
    for (const layout of ['list', 'themes'] as const) {
      const text = layout === 'list' ? '1\n'.repeat(IMPORT_LIMITS.rows) : `Zoo,${'1,'.repeat(IMPORT_LIMITS.cells - 1)}`;
      expect(run(custom([]), text, { layout }).skipped.length).toBeGreaterThan(IMPORT_LIMITS.cells - 2);
    }
  });
});

describe('undo after later edits', () => {
  const zoo = 'theme,word\n' + ['lion', 'tiger', 'bear', 'wolf', 'zebra'].map((w) => `Zoo,${w}`).join('\n');
  const patch = (spec: BookSpec, id: string, change: Partial<WordSearchSectionSpec>): BookSpec => ({
    ...spec,
    sections: spec.sections.map((s) => (s.id === id ? ({ ...s, ...change } as WordSearchSectionSpec) : s)),
  });
  const imported = (spec: BookSpec, text: string, o: Partial<ImportOptions> = {}) => ({ spec, applied: applyImport(spec, run(spec, text, o)) });

  it('is refused once an added section is changed, gone or replaced under its id', () => {
    const { spec, applied } = imported(defaultBookSpec(), zoo, { layout: 'themes' });
    expect(undoBlocked(applied, spec, applied)).toBe(false);
    expect(undoBlocked(patch(applied, 's2', { count: 3 }), spec, applied)).toBe(true);
    expect(undoBlocked(spec, spec, applied)).toBe(true);
    const reused = { ...spec, sections: [...spec.sections, defaultSection('wordsearch', 's2')] };
    expect(undoBlocked(reused, spec, applied)).toBe(true);
    // Changes elsewhere are fine, and stay.
    const elsewhere = patch({ ...applied, title: 'New' }, 's1', { gridSize: 12 });
    expect(undoBlocked(elsewhere, spec, applied)).toBe(false);
    expect(undoImport(elsewhere, spec, applied)).toEqual(patch({ ...spec, title: 'New' }, 's1', { gridSize: 12 }));
  });

  it('is refused once the imported words are changed; other settings stay', () => {
    const { spec, applied } = imported(custom(['cat']), 'lion');
    expect(undoBlocked(patch(applied, 's1', { words: { source: 'custom', list: ['cat', 'lion', 'mole'] } }), spec, applied)).toBe(true);
    const later = patch(applied, 's1', { wordsPerPuzzle: 6, difficulty: 'hard' });
    expect(undoBlocked(later, spec, applied)).toBe(false);
    expect(undoImport(later, spec, applied)).toEqual(patch(spec, 's1', { wordsPerPuzzle: 6, difficulty: 'hard' }));
  });

  it('takes back what was fitted along with the import', () => {
    const { spec, applied: raw } = imported(custom(['cat']), 'lion');
    const applied = patch({ ...raw, solutions: { include: true, perPage: 2 } }, 's1', { gridSize: 12 });
    expect(undoImport(applied, spec, applied)).toEqual(spec);
  });
});

describe('quotes, headings and rejected themes', () => {
  const five = ['lion', 'tiger', 'bear', 'wolf', 'zebra'];

  it('never merges lines of a word list', () => {
    const plan = run(custom([]), '"apple\nbanana\ncherry\nmango"\nkiwi');
    expect(plan.groups[0]!.words).toEqual(['banana', 'cherry', 'kiwi']);
    expect(plan.skipped.map((s) => s.row)).toEqual([1, 4]);
  });

  it('never joins two words from a quoted line break in a themed file', () => {
    const plan = run(custom([]), `Zoo,"ant\nbee",${five.join(',')}`, { layout: 'themes' });
    expect(plan.groups[0]!.words).toEqual(five);
    expect(reasons(plan)).toEqual(['1: has a line break inside quotes']);
  });

  it('takes a single line that looks like headings as a list', () => {
    expect(detectLayout('section, word, letter, page, author, printer')).toBe('list');
  });

  it('says which row was read as headings', () => {
    expect(run(custom([]), 'theme,word\nZoo,lion', { layout: 'themes' }).notes.join(' ')).toContain('Row 1 was read as the column headings: “theme, word”');
  });

  it('ignores delimiters inside quotes when choosing one', () => {
    const plan = run(custom([]), five.map((w) => `"Fish, shells, and more";${w}`).join('\n'), { layout: 'themes' });
    expect(plan.groups).toEqual([{ name: 'Fish, shells, and more', words: five }]);
  });

  it('lists the words of a theme it rejects', () => {
    const long = 'T'.repeat(BOOK_LIMITS.sectionTitle + 1);
    const plan = run(custom([]), `theme,word\n${long},tiger,bear\n日本,wolf`, { layout: 'themes' });
    expect(plan.skipped.map((s) => s.text)).toEqual(['tiger', 'bear', 'wolf']);
    expect(plan.skipped[0]!.reason).toContain('its theme name is longer than');
  });
});

describe('fitting after an import', () => {
  const zoo = 'theme,word\n' + ['lion', 'tiger', 'bear', 'wolf', 'zebra'].map((w) => `Zoo,${w}`).join('\n');
  const grid = (spec: BookSpec, id: string, gridSize: number): BookSpec => ({
    ...spec,
    sections: spec.sections.map((s) => (s.id === id ? ({ ...s, gridSize } as WordSearchSectionSpec) : s)),
  });

  it('is not the visitor’s own edit: undo still takes an added section away', () => {
    const spec = defaultBookSpec();
    const applied = applyImport(spec, run(spec, zoo, { layout: 'themes' }));
    const fitted = grid(applied, 's2', 11);
    const rebased = refitImport(spec, applied, applied, fitted);
    expect(undoBlocked(fitted, spec, rebased)).toBe(false);
    expect(undoImport(fitted, spec, rebased)).toEqual(spec);
  });

  it('leaves what was fitted in a section the import only filled, unless the import had changed it', () => {
    const spec = custom(['cat']);
    const applied = applyImport(spec, run(spec, 'lion'));
    const fitted = grid(applied, 's1', 11);
    expect(undoImport(fitted, spec, refitImport(spec, applied, applied, fitted))).toEqual(grid(spec, 's1', 11));
    const atImport = grid(applied, 's1', 13);
    const later = grid(applied, 's1', 11);
    expect(undoImport(later, spec, refitImport(spec, atImport, atImport, later))).toEqual(spec);
  });
});

describe('deliberately odd files', () => {
  it('plans them quickly', () => {
    const odd = ['"'.repeat(800_000), `${' '.repeat(400_000)}${'"x'.repeat(100_000)}`, '"x'.repeat(400_000), ' "'.repeat(400_000)];
    const start = performance.now();
    for (const text of odd) {
      detectLayout(text);
      for (const layout of ['list', 'themes'] as const) planImport(custom([]), text, options({ layout }));
    }
    expect(performance.now() - start).toBeLessThan(5000);
  }, 20_000);
});
