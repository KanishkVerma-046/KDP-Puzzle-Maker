import { describe, expect, it } from 'vitest';
import { autoFit } from '@lib/tools/builder';
import { planJobs } from './jobs';
import { layoutBook } from './layout';
import { bookLimits } from './limits';
import { defaultBookSpec, defaultSection, validateBookSpec, type BookSpec, type MazeSectionSpec } from './spec';

const book = (patch: Partial<MazeSectionSpec>, extra: Partial<BookSpec> = {}): BookSpec => ({
  ...defaultBookSpec(),
  sections: [{ ...defaultSection('maze', 's1'), count: 24, perPage: 1, audience: 'adults', size: { cols: 16, rows: 20 }, cellStyle: 'hex', ...patch }],
  ...extra,
});
const errors = (spec: BookSpec) => layoutBook(spec).issues.filter((i) => i.severity === 'error');

describe('hexagon cells in a book maze section', () => {
  it('are kept by the spec and the job, and absent for squares', () => {
    const spec = book({});
    expect((validateBookSpec(spec).spec.sections[0] as MazeSectionSpec).cellStyle).toBe('hex');
    expect(validateBookSpec(book({ cellStyle: undefined })).spec.sections[0]).not.toHaveProperty('cellStyle');
    expect(validateBookSpec(book({ cellStyle: 'round' as 'hex' })).issues.map((i) => i.path)).toEqual(['sections[0].cellStyle']);
    const plan = planJobs(layoutBook(spec));
    expect(plan.ok && plan.items[0]).toMatchObject({ options: { cellStyle: 'hex' } });
    expect(errors(spec)).toEqual([]);
  });

  it('are refused with a shape, by layout and jobs alike', () => {
    const spec = book({ shape: 'heart' });
    expect(errors(spec)).toEqual([expect.objectContaining({ code: 'maze-cells', path: 'sections[0].cellStyle' })]);
    expect(planJobs(layoutBook(spec)).ok).toBe(false);
  });

  it('are refused at the size when the page can’t hold them, and never resized', () => {
    for (const [patch, extra] of [
      [{ size: { cols: 40, rows: 50 } }, {}],
      [{ audience: 'kids', perPage: 4, size: { cols: 8, rows: 10 } }, {}],
      [{ audience: 'kids', size: { cols: 10, rows: 12 } }, { trim: '5x8' }],
    ] as const) {
      const spec = book(patch, extra);
      const issues = errors(spec);
      expect(issues).toContainEqual(expect.objectContaining({ path: 'sections[0].size' }));
      expect(issues.find((i) => i.path === 'sections[0].size')!.message).toMatch(/hexagon.* Choose /);
      const fitted = autoFit(spec, bookLimits(layoutBook(spec)));
      expect(fitted.spec.sections).toEqual(spec.sections);
    }
  });

  it('offers only solutions per page the layout accepts, on the heading page and after it', () => {
    for (const spec of [
      book({ count: 52, perPage: 2, size: { cols: 10, rows: 28 }, endpoints: 'corners' }, { trim: '7.44x9.69', largePrint: true }),
      book({ count: 52, size: { cols: 28, rows: 12 } }, { trim: '8.5x11' }),
    ]) {
      const offered = bookLimits(layoutBook(spec)).solutionsPerPage;
      expect(offered.length).toBeGreaterThan(0);
      for (const perPage of offered) expect(errors({ ...spec, solutions: { ...spec.solutions, perPage } }), `${perPage} a page`).toEqual([]);
    }
  });

  it('offers only sizes and counts the layout accepts', () => {
    for (const audience of ['kids', 'adults'] as const) {
      for (const trim of ['5x8', '8.5x11']) {
        const limits = bookLimits(layoutBook(book({ audience, size: { cols: 5, rows: 5 } }, { trim }))).sections[0]!;
        expect(limits.perPage).toContain(1);
        expect(errors(book({ audience, size: limits.maxMaze! }, { trim }))).toEqual([]);
      }
    }
  });
});
