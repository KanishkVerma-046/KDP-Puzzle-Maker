import { describe, expect, it } from 'vitest';
import { autoFit } from '@lib/tools/builder';
import { planJobs } from './jobs';
import { layoutBook } from './layout';
import { bookLimits } from './limits';
import { defaultBookSpec, defaultSection, validateBookSpec, type BookSpec, type MazeSectionSpec } from './spec';

const book = (patch: Partial<MazeSectionSpec>, extra: Partial<BookSpec> = {}): BookSpec => ({
  ...defaultBookSpec(),
  sections: [{ ...defaultSection('maze', 's1'), count: 24, perPage: 1, audience: 'adults', size: { cols: 16, rows: 20 }, cellStyle: 'circle', rings: 12, ...patch }],
  ...extra,
});
const errors = (spec: BookSpec) => layoutBook(spec).issues.filter((i) => i.severity === 'error');

describe('circular mazes in a book', () => {
  it('are kept by the spec and the job; rings are filled in, and dropped for other cells', () => {
    const spec = book({});
    expect(validateBookSpec(spec).spec.sections[0]).toEqual(spec.sections[0]);
    expect(validateBookSpec(book({ rings: undefined, audience: 'kids', difficulty: 'easy' })).spec.sections[0]).toMatchObject({ rings: 5 });
    expect(validateBookSpec(book({ rings: 3 })).issues.map((i) => i.path)).toEqual(['sections[0].rings']);
    expect(validateBookSpec(book({ cellStyle: undefined })).spec.sections[0]).not.toHaveProperty('rings');
    const plan = planJobs(layoutBook(spec));
    expect(plan.ok && plan.items[0]).toMatchObject({ options: { cols: 12, rows: 12, cellStyle: 'circle' } });
    expect(errors(spec)).toEqual([]);
  });

  it('are refused with a shape, and at the size when the page can’t hold them, never resized', () => {
    expect(errors(book({ shape: 'heart' }))).toEqual([expect.objectContaining({ code: 'maze-cells', path: 'sections[0].cellStyle' })]);
    for (const [patch, extra] of [
      [{ rings: 60 }, {}],
      [{ audience: 'kids', perPage: 4, rings: 6 }, {}],
      [{ audience: 'kids', rings: 8 }, { trim: '5x8' }],
    ] as const) {
      const spec = book(patch, extra);
      const issue = errors(spec).find((i) => i.path === 'sections[0].size')!;
      expect(issue.message).toMatch(/(rings|circular maze).* Choose /);
      expect(autoFit(spec, bookLimits(layoutBook(spec))).spec.sections).toEqual(spec.sections);
    }
  });

  it('where only two changes together make room, name both and never a disabled count alone', () => {
    const spec = book({ cellStyle: 'hex', rings: undefined, audience: 'kids', perPage: 2, endpoints: 'farthest' }, { trim: '5x8' });
    expect(bookLimits(layoutBook(spec)).sections[0]!.perPage).toEqual([]);
    expect(errors(spec).find((i) => i.path === 'sections[0].size')!.message).toMatch(/Choose a larger trim size and fewer mazes per page, then a size that fits\.$/);
  });

  it('offers only sizes, counts and solutions per page the layout accepts', () => {
    for (const audience of ['kids', 'adults'] as const) {
      for (const [trim, largePrint] of [['5x8', false], ['8.5x11', true]] as const) {
        const spec = book({ audience, rings: 4, count: 40 }, { trim, largePrint });
        const limits = bookLimits(layoutBook(spec));
        const { perPage, maxMaze } = limits.sections[0]!;
        expect(perPage).toContain(1);
        for (const n of perPage) expect(errors(book({ audience, rings: 4, count: 40, perPage: n as 1 }, { trim, largePrint }))).toEqual([]);
        const largest = book({ audience, rings: maxMaze!.rows, count: 40 }, { trim, largePrint });
        const offered = bookLimits(layoutBook(largest)).solutionsPerPage;
        for (const n of offered) expect(errors({ ...largest, solutions: { ...largest.solutions, perPage: n } })).toEqual([]);
        expect(offered.length).toBeGreaterThan(0);
      }
    }
  });
});
