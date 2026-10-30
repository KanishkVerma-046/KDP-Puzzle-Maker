import { describe, expect, it } from 'vitest';
import { MAX_GRID_SIZE } from '@lib/puzzles/wordsearch/limits';
import { PAPERBACK_TRIMS } from '@lib/kdp';
import { autoFit } from '@lib/tools/builder';
import { loadWordLists } from '@lib/wordlists/catalog';
import { BOOK_DEFAULTS } from './defaults';
import { layoutBook } from './layout';
import { bookLimits, defaultSolutionsPerPage } from './limits';
import { PUZZLES_PER_PAGE, SOLUTIONS_PER_PAGE } from './plan';
import { defaultBookSpec, defaultSection, type BookSpec, type SectionSpec } from './spec';

const wordLists = Object.fromEntries(loadWordLists().map((list) => [list.id, list]));
const context = { wordLists };
const book = (sections: SectionSpec[], patch: Partial<BookSpec> = {}): BookSpec => ({ ...defaultBookSpec(), ...patch, sections });
const limitsOf = (spec: BookSpec) => bookLimits(layoutBook(spec, context), context);
const withSection = (spec: BookSpec, s: number, patch: Partial<SectionSpec>): BookSpec => ({
  ...spec,
  sections: spec.sections.map((section, i) => (i === s ? ({ ...section, ...patch } as SectionSpec) : section)),
});
/** The fit issue codes the layout reports for a section. */
const fitCodes = (spec: BookSpec, s: number) =>
  layoutBook(spec, context)
    .issues.filter((i) => i.section === s && (i.code === 'puzzles-dont-fit' || i.code === 'solutions-dont-fit'))
    .map((i) => i.code);

const MIXED: SectionSpec[] = [
  { ...defaultSection('wordsearch'), count: 12, words: { source: 'themes', themes: ['animals', 'kitchen', 'sports'] } },
  { ...defaultSection('sudoku', 's2'), count: 12, difficulty: { easy: 50, expert: 50 } },
  { ...defaultSection('maze', 's3'), count: 6, audience: 'adults', difficulty: 'hard', size: { cols: 30, rows: 40 } },
];

const BOOKS: [string, BookSpec][] = [
  ['8.5 × 11', book(MIXED)],
  ['8.5 × 11, large print', book(MIXED, { largePrint: true })],
  ['8.5 × 11, large print, full answers', book(MIXED, { largePrint: true, largePrintAnswers: 'full' })],
  ['6 × 9', book(MIXED, { trim: '6x9' })],
  ['5 × 8, large print', book(MIXED, { trim: '5x8', largePrint: true })],
];

describe('bookLimits', () => {
  it.each(BOOKS)('offers exactly the puzzles per page the layout accepts (%s)', (_, spec) => {
    const limits = limitsOf(spec);
    spec.sections.forEach((section, s) => {
      for (const n of PUZZLES_PER_PAGE) {
        // Sizes small enough that only the count per page decides.
        const trial = withSection(spec, s, { perPage: n, ...(section.type === 'wordsearch' && { gridSize: 10 }), ...(section.type === 'maze' && { size: { cols: 5, rows: 5 } }) });
        const fits = !fitCodes({ ...trial, solutions: { include: false, perPage: 1 } }, s).includes('puzzles-dont-fit');
        expect(limitsOf(trial).sections[s]!.perPage.includes(n), `section ${s + 1}, ${n} per page`).toBe(fits);
      }
    });
    expect(limits.sections).toHaveLength(3);
  });

  it.each(BOOKS)('offers grid and maze sizes up to the largest that fits, puzzles and one solution a page (%s)', (_, book) => {
    const spec = { ...book, solutions: { include: true, perPage: 1 } };
    const { sections } = limitsOf(spec);
    const grid = sections[0]!.maxGrid;
    if (grid !== null) {
      expect(fitCodes(withSection(spec, 0, { gridSize: grid }), 0)).toEqual([]);
      if (grid < MAX_GRID_SIZE) expect(fitCodes(withSection(spec, 0, { gridSize: grid + 1 }), 0)).not.toEqual([]);
    }
    const maze = sections[2]!.maxMaze;
    if (maze !== null) {
      expect(fitCodes(withSection(spec, 2, { size: maze }), 2)).toEqual([]);
      expect(fitCodes(withSection(spec, 2, { size: { ...maze, cols: maze.cols + 1 } }), 2)).not.toEqual([]);
      expect(fitCodes(withSection(spec, 2, { size: { ...maze, rows: maze.rows + 1 } }), 2)).not.toEqual([]);
    }
  });

  it.each(BOOKS)('offers exactly the solutions per page every section accepts (%s)', (_, spec) => {
    // Small puzzles, so the thumbnails' own minimums decide.
    const small = book([withSection(spec, 0, { gridSize: 10 }).sections[0]!, spec.sections[1]!, { ...spec.sections[2]!, size: { cols: 5, rows: 5 } } as SectionSpec], spec);
    const { solutionsPerPage } = limitsOf(small);
    for (let n = SOLUTIONS_PER_PAGE.min; n <= SOLUTIONS_PER_PAGE.max; n++) {
      const fits = small.sections.every((_, s) => !fitCodes({ ...small, solutions: { include: true, perPage: n } }, s).includes('solutions-dont-fit'));
      expect(solutionsPerPage.includes(n), `${n} solutions per page`).toBe(fits);
    }
  });

  it.each(BOOKS)('never offers a larger size with solutions than without (%s)', (_, spec) => {
    const on = limitsOf({ ...spec, solutions: { include: true, perPage: 1 } }).sections;
    const off = limitsOf({ ...spec, solutions: { include: false, perPage: 1 } }).sections;
    expect(on[0]!.maxGrid ?? 0).toBeLessThanOrEqual(off[0]!.maxGrid ?? 0);
    expect(on[2]!.maxMaze?.cols ?? 0).toBeLessThanOrEqual(off[2]!.maxMaze?.cols ?? 0);
  });

  it('checks every theme a word search section rotates through, at its worst', () => {
    const one = (themes: string[]) => limitsOf(book([{ ...defaultSection('wordsearch'), count: 6, perPage: 2, words: { source: 'themes', themes } }], { trim: '6x9' })).sections[0]!.maxGrid;
    const each = ['animals', 'kitchen', 'weather'].map((t) => one([t]));
    expect(one(['animals', 'kitchen', 'weather'])).toBe(Math.min(...each.map((g) => g ?? 0)));
  });

  it('offers everything while the text can’t be measured or a word list isn’t loaded', () => {
    const unmeasured = limitsOf(book(MIXED, { title: 'Puzzles ✓', trim: '5x8', largePrint: true }));
    expect(unmeasured.unknown).toBe(true);
    expect(unmeasured.sections[0]!.perPage).toEqual([...PUZZLES_PER_PAGE]);
    const notLoaded = bookLimits(layoutBook(book(MIXED)), {});
    expect(notLoaded.sections[0]!.maxGrid).toBe(MAX_GRID_SIZE);
  });
});

describe('defaultSolutionsPerPage', () => {
  it('is the book default where it fits', () => {
    expect(defaultSolutionsPerPage('wordsearch', '8.5x11', 100)).toBe(BOOK_DEFAULTS.solutionsPerPage);
    expect(defaultSolutionsPerPage('sudoku', '5x8', 50)).toBe(BOOK_DEFAULTS.solutionsPerPage);
  });

  it('falls back to the largest count that fits', () => {
    expect(defaultSolutionsPerPage('wordsearch', '5x8', 50)).toBe(2);
  });

  it('reads any count, even one the planner will refuse', () => {
    expect(defaultSolutionsPerPage('maze', '6x9', 0)).toBe(defaultSolutionsPerPage('maze', '6x9', 1));
    expect(defaultSolutionsPerPage('maze', '6x9', 9999)).toBe(defaultSolutionsPerPage('maze', '6x9', 500));
  });

  it.each(PAPERBACK_TRIMS.trims.map((t) => t.id))('is what auto-fit leaves a new book of one section with (%s)', (trim) => {
    for (const type of ['wordsearch', 'sudoku', 'maze'] as const) {
      for (const count of [50, 400]) {
        const spec = book([{ ...defaultSection(type), count }], { trim });
        const fitted = autoFit(spec, bookLimits(layoutBook(spec))).spec;
        expect(defaultSolutionsPerPage(type, trim, count), `${type}, ${count}`).toBe(fitted.solutions.perPage);
      }
    }
  });
});
