import { describe, expect, it } from 'vitest';
import { mazePresetFor } from '@lib/puzzles/maze/presets';
import { BOOK_PLAN_LIMITS } from './plan';
import {
  BOOK_LIMITS,
  BOOK_SPEC_VERSION,
  copyrightParagraphs,
  DEFAULT_COPYRIGHT_TEXT,
  defaultBookSpec,
  defaultSection,
  newSectionId,
  parseSpec,
  serializeSpec,
  SPEC_MIGRATIONS,
  validateBookSpec,
  type BookSpec,
} from './spec';

const paths = (raw: unknown) => validateBookSpec(raw).issues.map((i) => i.path);

describe('BookSpec defaults', () => {
  it('fills every missing field, so an empty object is a whole book', () => {
    const { spec, issues } = validateBookSpec({});
    expect(issues).toEqual([]);
    expect(spec).toEqual(defaultBookSpec());
    expect(spec).toMatchObject({
      specVersion: BOOK_SPEC_VERSION,
      trim: '8.5x11',
      paper: 'black-white',
      bleed: false,
      margins: 'recommended',
      largePrint: false,
      pageNumbers: { show: true, position: 'outside' },
      frontMatter: { title: true, copyright: true, belongsTo: true, howToPlay: true },
      numbering: 'global',
      solutions: { include: true, perPage: 4 },
      startOnRight: true,
      frontMatterNumbers: false,
      copyrightCredit: false,
      copyrightText: 'Copyright © {year} {author}. All rights reserved.',
      blankPageStyle: 'blank',
    });
    expect(spec.sections).toEqual([defaultSection('wordsearch')]);
  });

  it('gives each section type its own defaults, filling what a section leaves out', () => {
    const { spec, issues } = validateBookSpec({ sections: [{ type: 'sudoku' }, { type: 'maze', audience: 'adults', difficulty: 'hard' }, { type: 'wordsearch', count: 20 }] });
    expect(issues).toEqual([]);
    expect(spec.sections[0]).toEqual({ type: 'sudoku', id: 's1', variant: 0, count: 50, perPage: 1, title: 'Sudoku', size: 9, difficulty: 'medium', order: 'as-generated' });
    const hard = mazePresetFor('adults', 'hard');
    // A maze section takes its level's algorithm, Finish and the middle of the audience's range.
    expect(spec.sections[1]).toMatchObject({
      type: 'maze',
      audience: 'adults',
      difficulty: 'hard',
      algorithm: hard.algorithm,
      endpoints: hard.endpoints,
      size: { cols: Math.round((hard.cols.min + hard.cols.max) / 2), rows: Math.round((hard.rows.min + hard.rows.max) / 2) },
    });
    expect(spec.sections[2]).toEqual({ ...defaultSection('wordsearch', 's3'), count: 20 });
  });
});

describe('validateBookSpec', () => {
  it('accepts a full, valid spec unchanged', () => {
    const full: BookSpec = {
      ...defaultBookSpec(),
      seed: 77,
      title: 'Big Book of Puzzles',
      subtitle: 'Word search, sudoku and mazes',
      author: 'A. Writer',
      trim: '6x9',
      paper: 'black-cream',
      bleed: true,
      margins: 'minimum',
      largePrint: true,
      pageNumbers: { show: true, position: 'centre' },
      frontMatter: { title: true, copyright: true, belongsTo: false, howToPlay: true },
      numbering: 'per-section',
      solutions: { include: true, perPage: 4 },
      startOnRight: false,
      frontMatterNumbers: true,
      copyrightCredit: true,
      copyrightText: '{title}\nCopyright © {year} {author}. All rights reserved.',
      blankPageStyle: 'notes',
      sections: [
        { ...defaultSection('wordsearch'), words: { source: 'custom', list: ['Apple', 'Banana', 'Cherry', 'Grape', 'Lemon', 'Mango'] }, wordsPerPuzzle: 5, gridSize: 10, difficulty: 'easy', answerStyle: 'capsule' },
        { ...defaultSection('sudoku', 'puzzles-2'), difficulty: { easy: 25, medium: 25, hard: 25, expert: 25 }, order: 'easiest-first' },
        { ...defaultSection('maze', 'm'), size: { cols: 9, rows: 12 }, algorithm: 'prim', endpoints: 'farthest' },
      ],
    };
    expect(validateBookSpec(full)).toEqual({ spec: full, issues: [] });
  });

  it('round-trips through JSON with no changes', () => {
    const spec = validateBookSpec({ title: 'Trip', sections: [{ type: 'sudoku', difficulty: { easy: 50, hard: 50 } }, { type: 'maze' }] }).spec;
    const again = validateBookSpec(JSON.parse(JSON.stringify(spec)));
    expect(again).toEqual({ spec, issues: [] });
    expect(JSON.stringify(again.spec)).toBe(JSON.stringify(spec));
  });

  it('ignores unknown fields, at the top and in sections', () => {
    const { spec, issues } = validateBookSpec({ colour: 'red', sections: [{ type: 'sudoku', sparkle: true }] });
    expect(issues).toEqual([]);
    expect(spec).not.toHaveProperty('colour');
    expect(spec.sections[0]).not.toHaveProperty('sparkle');
  });

  it('names each bad field with its path, in plain English, and uses the default there', () => {
    const { spec, issues } = validateBookSpec({
      seed: -3,
      trim: '9x12',
      paper: 'gold',
      pageNumbers: { position: 'top' },
      solutions: { perPage: 12 },
      sections: [
        { type: 'sudoku', count: 0, perPage: 3, difficulty: { easy: 60, hard: 30 } },
        { type: 'maze', size: { cols: 2, rows: 500 }, audience: 'teens' },
        { type: 'wordsearch', words: { source: 'themes', themes: [] }, gridSize: 40, wordsPerPuzzle: 'lots' },
        { type: 'cryptogram' },
      ],
    });
    expect(issues.map((i) => i.path)).toEqual([
      'seed',
      'trim',
      'paper',
      'pageNumbers.position',
      'solutions.perPage',
      'sections[0].count',
      'sections[0].perPage',
      'sections[0].difficulty',
      'sections[1].audience',
      'sections[1].size',
      'sections[2].words.themes',
      'sections[2].wordsPerPuzzle',
      'sections[2].gridSize',
      'sections[3].type',
    ]);
    const message = (path: string) => issues.find((i) => i.path === path)!.message;
    expect(message('trim')).toBe('“9x12” is not a KDP paperback trim size.');
    expect(message('solutions.perPage')).toBe(`Solutions per page must be a whole number from 1 to 9.`);
    expect(message('sections[0].perPage')).toBe('Section 1 (Sudoku): puzzles per page must be 1, 2 or 4.');
    expect(message('sections[0].difficulty')).toBe('Section 1 (Sudoku): the difficulty mix must add up to 100%; it adds up to 90%.');
    expect(message('sections[1].size')).toMatch(/^Section 2 \(Maze\): the maze size must be whole numbers from 5 to 100/);
    expect(message('sections[3].type')).toBe('Section 4: choose word search, sudoku, maze, word scramble, number fill-in or crossword.');
    // Defaults stand in for the bad values; the unknown section type is left out.
    expect(spec).toMatchObject({ seed: defaultBookSpec().seed, trim: '8.5x11', paper: 'black-white', pageNumbers: { show: true, position: 'outside' } });
    expect(spec.sections.map((s) => s.type)).toEqual(['sudoku', 'maze', 'wordsearch']);
    expect(spec.sections[0]).toMatchObject({ count: 50, perPage: 1, difficulty: 'medium' });
  });

  it('shares the page count planner’s limits', () => {
    expect(BOOK_LIMITS.puzzlesPerSection).toBe(BOOK_PLAN_LIMITS.puzzlesPerSection);
    expect(BOOK_LIMITS.puzzlesPerSection).toBe(500);
    expect(BOOK_LIMITS.sections).toBe(BOOK_PLAN_LIMITS.sections);
  });

  it('checks strings, word lists and counts against the book limits', () => {
    expect(paths({ title: 'x'.repeat(BOOK_LIMITS.title + 1) })).toEqual(['title']);
    expect(paths({ sections: Array.from({ length: BOOK_LIMITS.sections + 1 }, () => ({ type: 'sudoku' })) })).toEqual(['sections']);
    expect(paths({ sections: [{ type: 'sudoku', count: BOOK_LIMITS.puzzlesPerSection + 1 }] })).toEqual(['sections[0].count']);
    expect(paths({ sections: [{ type: 'wordsearch', words: { source: 'custom', list: [] } }] })).toEqual(['sections[0].words.list']);
    expect(paths({ sections: [{ type: 'wordsearch', words: { source: 'custom', list: ['ok', 42] } }] })).toEqual(['sections[0].words.list']);
    expect(paths({ sections: [{ type: 'wordsearch', words: { source: 'themes', themes: ['Not An Id'] } }] })).toEqual(['sections[0].words.themes']);
    expect(paths({ sections: [] })).toEqual(['sections']);
    expect(paths('a string')).toEqual(['']);
  });

  it('accepts a single difficulty or a mix, and drops mix levels at 0%', () => {
    expect(validateBookSpec({ sections: [{ type: 'sudoku', difficulty: 'expert' }] }).spec.sections[0]).toMatchObject({ difficulty: 'expert' });
    const { spec, issues } = validateBookSpec({ sections: [{ type: 'sudoku', difficulty: { easy: 0, medium: 40, hard: 60 } }] });
    expect(issues).toEqual([]);
    expect(spec.sections[0]).toMatchObject({ difficulty: { medium: 40, hard: 60 } });
    expect(paths({ sections: [{ type: 'sudoku', difficulty: { medium: 50.5, hard: 49.5 } }] })).toEqual(['sections[0].difficulty']);
    expect(paths({ sections: [{ type: 'sudoku', difficulty: { tricky: 100 } }] })).toEqual(['sections[0].difficulty']);
  });
});

describe('copyright text', () => {
  it('fills {year}, {title} and {author}, one paragraph per line break', () => {
    const spec = { ...defaultBookSpec(), title: ' Puzzles ', author: 'A. Writer', copyrightText: '{title}\r\n\nCopyright © {year} {author}.  All rights reserved.' };
    expect(copyrightParagraphs(spec, 2026)).toEqual(['Puzzles', 'Copyright © 2026 A. Writer. All rights reserved.']);
    expect(copyrightParagraphs({ ...spec, author: '', copyrightText: DEFAULT_COPYRIGHT_TEXT }, 2030)).toEqual(['Copyright © 2030. All rights reserved.']);
  });

  it('refuses an unknown placeholder or a text too long', () => {
    const { issues } = validateBookSpec({ copyrightText: 'Copyright {yeer} me' });
    expect(issues).toEqual([{ path: 'copyrightText', message: 'The copyright text has “{yeer}”; the placeholders are {year}, {title} and {author}.' }]);
    expect(paths({ copyrightText: 'x'.repeat(BOOK_LIMITS.copyrightText + 1) })).toEqual(['copyrightText']);
    expect(paths({ blankPageStyle: 'dotted' })).toEqual(['blankPageStyle']);
  });
});

describe('section ids', () => {
  it('gives sections without ids s1, s2… by position', () => {
    const { spec, issues } = validateBookSpec({ sections: [{ type: 'sudoku' }, { type: 'maze' }, { type: 'wordsearch' }] });
    expect(issues).toEqual([]);
    expect(spec.sections.map((s) => s.id)).toEqual(['s1', 's2', 's3']);
  });

  it('keeps each section’s own id wherever the section moves', () => {
    const { spec } = validateBookSpec({ sections: [{ type: 'maze', id: 's3' }, { type: 'sudoku', id: 's1' }, { type: 'wordsearch', id: 'extra' }] });
    expect(spec.sections.map((s) => [s.type, s.id])).toEqual([['maze', 's3'], ['sudoku', 's1'], ['wordsearch', 'extra']]);
  });

  it('replaces a bad or repeated id with a fresh one, as an issue', () => {
    const { spec, issues } = validateBookSpec({ sections: [{ type: 'sudoku', id: 's2' }, { type: 'maze', id: 's2' }, { type: 'maze', id: 'Not OK!' }, { type: 'sudoku' }] });
    expect(issues).toEqual([
      { path: 'sections[1].id', message: 'Section 2: another section already has the id “s2”.' },
      { path: 'sections[2].id', message: 'Section 3: a section id is 1 to 12 lowercase letters, digits or hyphens.' },
    ]);
    // Section 2's positional id, s2, is taken: it gets s3, which pushes the next ones on.
    expect(spec.sections.map((s) => s.id)).toEqual(['s2', 's3', 's4', 's5']);
  });

  it('makes a new section’s id one past the highest “sN”', () => {
    expect(newSectionId([])).toBe('s1');
    expect(newSectionId([{ id: 's1' }, { id: 's7' }, { id: 'extra' }])).toBe('s8');
  });
});

describe('section variants', () => {
  it('start at 0 and take any whole number up to the seed range', () => {
    expect(defaultSection('maze').variant).toBe(0);
    const { spec, issues } = validateBookSpec({ sections: [{ type: 'sudoku', variant: 3 }, { type: 'maze' }] });
    expect(issues).toEqual([]);
    expect(spec.sections.map((s) => s.variant)).toEqual([3, 0]);
    expect(validateBookSpec({ sections: [{ type: 'sudoku', variant: -1 }] }).issues).toEqual([
      { path: 'sections[0].variant', message: 'Section 1 (Sudoku): the puzzle variant must be a whole number from 0.' },
    ]);
    expect(paths({ sections: [{ type: 'sudoku', variant: 1.5 }] })).toEqual(['sections[0].variant']);
  });
});

describe('settings file', () => {
  const spec: BookSpec = {
    ...defaultBookSpec(),
    title: 'Big Book of Puzzles',
    seed: 77,
    sections: [{ ...defaultSection('wordsearch'), variant: 2 }, defaultSection('maze', 's2')],
  };

  it('writes the spec as readable JSON, starting with its version, and reads it back unchanged', () => {
    const text = serializeSpec(spec);
    expect(text.startsWith(`{\n  "specVersion": ${BOOK_SPEC_VERSION},`)).toBe(true);
    expect(text.endsWith('}\n')).toBe(true);
    expect(parseSpec(text)).toEqual({ ok: true, spec });
    // A file from before a field existed gets its default.
    const { variant: _, ...old } = spec.sections[1]!;
    expect(parseSpec(JSON.stringify({ ...spec, sections: [spec.sections[0], old] }))).toEqual({ ok: true, spec });
  });

  it('refuses a file that isn’t book settings, in plain words', () => {
    const refuse = (text: string) => {
      const result = parseSpec(text);
      if (result.ok) throw new Error('expected a refusal');
      return result;
    };
    expect(refuse('not json').message).toBe('This file isn’t a book settings file: it isn’t JSON.');
    expect(refuse('[1, 2]').message).toBe('This file isn’t a book settings file: it has no book settings in it.');
    expect(refuse('{"name": "something else"}').message).toBe('This file isn’t a book settings file: it has no book settings in it.');
    expect(refuse(' '.repeat(1_000_001)).message).toBe('This file is too large to be a book settings file.');
    const newer = refuse(JSON.stringify({ ...spec, specVersion: BOOK_SPEC_VERSION + 1 }));
    expect(newer.issues).toEqual([`This book was saved by a newer version of the book builder (version ${BOOK_SPEC_VERSION + 1}). Reload the page and try again.`]);
  });

  it('lists each bad setting by name rather than loading defaults in their place', () => {
    const result = parseSpec(JSON.stringify({ ...spec, trim: '9x9', sections: [{ ...spec.sections[0], count: 0 }] }));
    expect(result).toEqual({
      ok: false,
      message: 'Some settings in this file can’t be used:',
      issues: ['“9x9” is not a KDP paperback trim size.', 'Section 1 (Word Search): the puzzle count must be a whole number from 1 to 500.'],
    });
  });
});

describe('spec versions', () => {
  it('has a migration hook per version, empty while there is only version 1', () => {
    expect(BOOK_SPEC_VERSION).toBe(1);
    expect(Object.keys(SPEC_MIGRATIONS)).toEqual([]);
  });

  it('treats a missing version as the current one and refuses a newer one', () => {
    expect(validateBookSpec({ specVersion: 1 }).issues).toEqual([]);
    const newer = validateBookSpec({ specVersion: 2, title: 'From the future' });
    expect(newer.issues).toEqual([{ path: 'specVersion', message: 'This book was saved by a newer version of the book builder (version 2). Reload the page and try again.' }]);
    expect(newer.spec).toEqual(defaultBookSpec());
    expect(paths({ specVersion: 0 })).toEqual(['specVersion']);
  });
});
