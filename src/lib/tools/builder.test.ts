import { describe, expect, it } from 'vitest';
import { layoutBook, type BookIssue } from '@lib/book/layout';
import { bookLimits } from '@lib/book/limits';
import { preflightBook } from '@lib/book/preflight';
import { defaultBookSpec, defaultSection, validateBookSpec, type BookSpec, type WordSearchSectionSpec } from '@lib/book/spec';
import { PAPERBACK_TRIMS } from '@lib/kdp';
import { loadWordLists } from '@lib/wordlists/catalog';
import {
  addSection,
  autoFit,
  bookAnnouncement,
  COMMON_TRIMS,
  CUSTOM_MIX,
  customMixLabel,
  fieldForPath,
  issuesByField,
  issueTarget,
  moveSection,
  PART_IDS,
  rerollSection,
  SAMPLE_THEMES,
  sampleBook,
  sectionId,
  sectionSummary,
  settingsFileName,
  SUDOKU_MIX_CHOICES,
  sudokuChoiceId,
  sudokuChoicesFor,
  sudokuCountMax,
  sudokuDifficultyForSize,
  trimOptions,
} from './builder';

const wordLists = Object.fromEntries(loadWordLists().map((list) => [list.id, list]));
const context = { wordLists };
const fit = (spec: BookSpec) => autoFit(spec, bookLimits(layoutBook(spec, context), context));

describe('sample book', () => {
  it('is valid and exports as it is: no blocking issue, nothing for auto-fit to change', () => {
    const spec = sampleBook();
    expect(validateBookSpec(spec).issues).toEqual([]);
    const layout = layoutBook(spec, context);
    expect(layout.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(fit(spec).changes).toEqual([]);
    expect(spec).toMatchObject({ trim: '8.5x11', largePrint: true });
    expect(spec.sections.length).toBeLessThanOrEqual(2);
    expect(spec.sections[0]).toMatchObject({ type: 'wordsearch', count: 40, words: { source: 'themes', themes: [...SAMPLE_THEMES] } });
    for (const theme of SAMPLE_THEMES) expect(wordLists[theme], theme).toBeDefined();
  });
});

describe('choices', () => {
  it('offers the common trims first, then every other KDP size once', () => {
    const [common, all] = trimOptions();
    expect(common!.options.map((o) => o.value)).toEqual([...COMMON_TRIMS]);
    expect([...common!.options, ...all!.options].map((o) => o.value).sort()).toEqual(PAPERBACK_TRIMS.trims.map((t) => t.id).sort());
  });

  it('names a sudoku difficulty by its level, its preset mix or as your own mix', () => {
    expect(sudokuChoiceId('hard')).toBe('hard');
    for (const choice of SUDOKU_MIX_CHOICES) {
      expect(sudokuChoiceId(choice.difficulty)).toBe(choice.id);
      // Each preset is a valid mix.
      expect(validateBookSpec({ sections: [{ type: 'sudoku', difficulty: choice.difficulty }] }).issues).toEqual([]);
    }
    expect(sudokuChoiceId({ easy: 60, hard: 40 })).toBe(CUSTOM_MIX);
    expect(customMixLabel({ easy: 60, hard: 40 })).toBe('Your mix: 60% easy, 40% hard');
  });

  it('sums a section up in a line', () => {
    expect(sectionSummary({ ...defaultSection('maze'), count: 1, perPage: 2 })).toBe('1 maze, 2 per page');
    expect(sectionSummary({ ...defaultSection('wordsearch'), count: 40 })).toBe('40 word searches, 1 per page');
  });
});

describe('issue to field', () => {
  const spec: BookSpec = { ...defaultBookSpec(), sections: [defaultSection('wordsearch', 's1'), defaultSection('maze', 's4')] };

  it('points each path at its field, a section’s by the section’s id', () => {
    expect(fieldForPath('title', spec)).toBe('builder-title');
    expect(fieldForPath('copyrightText', spec)).toBe('builder-copyright-text');
    expect(fieldForPath('solutions.perPage', spec)).toBe('builder-solutions-per-page');
    expect(fieldForPath('frontMatter.howToPlay', spec)).toBe('builder-front-matter-how-to-play');
    expect(fieldForPath('sections[1].size', spec)).toBe('builder-s4-size');
    expect(fieldForPath('sections[0].gridSize', spec)).toBe('builder-s1-grid-size');
    expect(fieldForPath('sections[0].words.themes', spec)).toBe('builder-s1-words');
    expect(fieldForPath('sections[0].words.list', spec)).toBe('builder-s1-words');
    expect(fieldForPath('sections[1]', spec)).toBe(sectionId('s4'));
    expect(fieldForPath('sections', spec)).toBe(PART_IDS.sections);
    expect(fieldForPath('sections[7].count', spec)).toBe(PART_IDS.sections);
    expect(fieldForPath('', spec)).toBeNull();
  });

  it('groups a layout’s issues by field; issues without a field stay in the review', () => {
    const tooShort: BookSpec = { ...spec, title: 'Puzzles ✓', sections: [{ ...defaultSection('wordsearch', 's1'), count: 2 }] };
    const layout = layoutBook(tooShort, context);
    const byField = issuesByField(layout.issues, layout.spec);
    expect(byField.get('builder-title')!.map((i) => i.code)).toEqual(['unsupported-character']);
    const pageCount = layout.issues.find((i) => i.code === 'page-count-too-low')!;
    expect([...byField.values()].flat()).not.toContain(pageCount);
    expect(issueTarget(pageCount, layout.spec)).toBe(PART_IDS.review);
    const section: BookIssue = { code: 'puzzles-dont-fit', severity: 'error', message: '', section: 1 };
    expect(issueTarget(section, spec)).toBe(sectionId('s4'));
    expect(issueTarget({ ...section, path: 'sections[1].perPage' }, spec)).toBe('builder-s4-per-page');
  });

  it('gives every path the spec validator can report a field the builder has', () => {
    const { issues } = validateBookSpec({
      ...defaultBookSpec(),
      seed: -1,
      title: 1,
      trim: 'x',
      paper: 'x',
      largePrint: 1,
      largePrintAnswers: 'x',
      pageNumbers: { show: 1, position: 'x' },
      frontMatter: { title: 1, copyright: 1, belongsTo: 1, howToPlay: 1 },
      numbering: 'x',
      solutions: { include: 1, perPage: 0 },
      startOnRight: 1,
      frontMatterNumbers: 1,
      copyrightCredit: 1,
      copyrightText: '{x}',
      blankPageStyle: 'x',
      sections: [
        { type: 'wordsearch', count: 0, perPage: 3, title: 1, words: { source: 'themes', themes: [] }, wordsPerPuzzle: 1, gridSize: 1, difficulty: 'x', answerStyle: 'x' },
        { type: 'sudoku', difficulty: 'x', order: 'x' },
        { type: 'maze', audience: 'x', difficulty: 'x', size: 1, algorithm: 'x', endpoints: 'x' },
      ],
    });
    expect(issues.length).toBeGreaterThan(30);
    const fields = issues.map((i) => fieldForPath(i.path, defaultBookSpec()));
    expect(fields.every((f) => f !== null && f.startsWith('builder-'))).toBe(true);
  });
});

describe('autoFit', () => {
  it('brings a grid, a count per page and the solutions back inside what fits, and says so', () => {
    const big: BookSpec = { ...defaultBookSpec(), trim: '6x9', solutions: { include: true, perPage: 9 }, sections: [{ ...defaultSection('wordsearch'), count: 40, perPage: 4, gridSize: 20 }] };
    let spec = big;
    const said: string[] = [];
    for (let pass = 0; pass < 4; pass++) {
      const { spec: next, changes } = fit(spec);
      said.push(...changes);
      spec = next;
    }
    expect(fit(spec).changes).toEqual([]);
    expect(layoutBook(spec, context).issues.filter((i) => i.severity === 'error')).toEqual([]);
    // 6 × 9 still takes 4 a page at a smaller grid, so the grid comes down, then the solutions.
    expect(said).toEqual(['Section 1 (Word Search): grid set to 11 × 11, the largest that fits.', 'Solutions: 2 per page, the most that fit.']);
    // Large print takes one a page: the count comes down first, then the grid fits.
    const large = fit({ ...big, largePrint: true, sections: [{ ...(big.sections[0] as WordSearchSectionSpec), gridSize: 10 }] });
    expect(large.changes).toEqual(['Section 1 (Word Search): 1 per page, the most that fit.', 'Solutions: 2 per page, the most that fit.']);
  });

  it('leaves a book that fits alone, and changes nothing while the text can’t be measured', () => {
    const spec = { ...defaultBookSpec(), sections: [{ ...defaultSection('maze'), count: 4 }] };
    expect(fit(spec)).toEqual({ spec, changes: [] });
    const unmeasured = { ...spec, title: '✓', largePrint: true, trim: '5x8', sections: [{ ...defaultSection('wordsearch'), gridSize: 25 }] };
    expect(fit(unmeasured).changes).toEqual([]);
  });
});

describe('section edits', () => {
  const spec = { ...defaultBookSpec(), sections: [defaultSection('wordsearch', 's1'), defaultSection('sudoku', 's2')] };

  it('adds a section with a fresh id, moves one and gives one new puzzles', () => {
    const added = addSection(spec, 'maze');
    expect(added.sections.map((s) => [s.type, s.id])).toEqual([
      ['wordsearch', 's1'],
      ['sudoku', 's2'],
      ['maze', 's3'],
    ]);
    expect(moveSection(added, 's3', -1).sections.map((s) => s.id)).toEqual(['s1', 's3', 's2']);
    expect(moveSection(added, 's1', -1)).toBe(added);
    const rerolled = rerollSection(rerollSection(added, 's2'), 's2');
    expect(rerolled.sections.map((s) => s.variant)).toEqual([0, 2, 0]);
  });
});

describe('words', () => {
  it('announces the page count, spine and what’s left to fix', () => {
    const report = preflightBook(layoutBook(sampleBook(), context));
    expect(bookAnnouncement(report)).toMatch(/^\d+ pages, spine 0\.\d+ in\. Ready to export\.$/);
    const blocked = preflightBook(layoutBook({ ...sampleBook(), title: '✓' }, context));
    expect(bookAnnouncement(blocked)).toMatch(/1 issue to fix\.$/);
  });

  it('names the settings file after the PDF', () => {
    expect(settingsFileName('large-print-puzzles-8.5x11.pdf')).toBe('large-print-puzzles-8.5x11-settings.json');
  });
});

describe('sudoku grid sizes in the builder (T20b)', () => {
  it('offers easy and medium, and their one mix, on the small grids', () => {
    expect(sudokuChoicesFor(9).levels.map((c) => c.id)).toEqual(['easy', 'medium', 'hard', 'expert']);
    expect(sudokuChoicesFor(4)).toEqual({ levels: [expect.objectContaining({ id: 'easy' }), expect.objectContaining({ id: 'medium' })], mixes: [expect.objectContaining({ id: 'easy-medium' })] });
  });

  it('keeps what a small grid offers when the size changes, and caps 4 × 4 at 288', () => {
    expect(sudokuDifficultyForSize('hard', 9)).toBe('hard');
    expect(sudokuDifficultyForSize('hard', 6)).toBe('medium');
    expect(sudokuDifficultyForSize('easy', 4)).toBe('easy');
    expect(sudokuDifficultyForSize({ easy: 34, medium: 33, hard: 33 }, 4)).toEqual({ easy: 50, medium: 50 });
    expect(sudokuDifficultyForSize({ easy: 60, medium: 40 }, 4)).toEqual({ easy: 60, medium: 40 });
    expect(sudokuDifficultyForSize({ medium: 34, hard: 33, expert: 33 }, 6)).toBe('medium');
    expect(sudokuDifficultyForSize({ easy: 50, hard: 50 }, 6)).toBe('easy');
    expect(sudokuCountMax(4)).toBe(288);
    expect(sudokuCountMax(6)).toBe(500);
  });
});


describe('section title pages and auto-fit (R12)', () => {
  // 150 pages without them: the two title pages cross into the next gutter band.
  const at = (dividerPages: boolean, gridSize = 23): BookSpec => ({
    ...defaultBookSpec(),
    ...(dividerPages && { dividerPages }),
    trim: '5.5x8.5',
    startOnRight: false,
    frontMatter: { title: true, copyright: true, belongsTo: false, howToPlay: false },
    solutions: { include: true, perPage: 1 },
    sections: [
      { ...defaultSection('wordsearch', 's1'), count: 37, gridSize },
      { ...defaultSection('wordsearch', 's2'), count: 37, gridSize },
    ],
  });
  const fitted = (spec: BookSpec, keep: boolean) => {
    const limitsOf = (s: BookSpec) => bookLimits(layoutBook(s, context), context);
    return autoFit(spec, limitsOf(spec), keep ? limitsOf({ ...spec, dividerPages: undefined }) : undefined);
  };

  it('never shrinks a grid because of them, so no puzzle changes', () => {
    expect(fitted(at(false), false).changes).toEqual([]);
    expect(fitted(at(true), false).changes).not.toEqual([]);
    expect(fitted(at(true), true)).toEqual({ spec: at(true), changes: [] });
  });

  it('says why the grid no longer fits', () => {
    const issues = layoutBook(at(true), context).issues.filter((i) => i.code === 'puzzles-dont-fit');
    expect(issues).toHaveLength(2);
    for (const issue of issues) expect(issue.message).toMatch(/turn section title pages off/);
  });

  it('still shrinks a grid that doesn’t fit without them', () => {
    expect(fitted(at(true, 25), true).changes).not.toEqual([]);
  });
});
