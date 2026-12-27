import { describe, expect, it } from 'vitest';
import { autoFit } from '@lib/tools/builder';
import { exportBookBytes } from '@lib/workers/book-export';
import { localFonts } from '@lib/workers/__tests__/fake-pdf-worker';
import { SHAPE_IDS } from '@lib/puzzles/wordsearch/shapes';
import { planJobs } from './jobs';
import { layoutBook } from './layout';
import { bookLimits } from './limits';
import { defaultBookSpec, defaultSection, validateBookSpec, type BookSpec, type MazeSectionSpec } from './spec';

const section = (patch: Partial<MazeSectionSpec> = {}): MazeSectionSpec => ({ ...defaultSection('maze', 's1'), count: 30, size: { cols: 12, rows: 14 }, shape: 'heart', ...patch });
const book = (patch: Partial<MazeSectionSpec> = {}, rest: Partial<BookSpec> = {}): BookSpec => ({ ...defaultBookSpec(), trim: '8.5x11', sections: [section(patch)], ...rest });
const errors = (spec: BookSpec) => layoutBook(spec).issues.filter((i) => i.severity === 'error');

describe('shaped mazes in a book', () => {
  it('are off unless the section names a shape, and keep the spec version', () => {
    const { shape: _, ...rectangle } = section();
    const plain = validateBookSpec({ ...book(), sections: [rectangle] });
    expect('shape' in plain.spec.sections[0]!).toBe(false);
    expect('shape' in defaultSection('maze')).toBe(false);
    expect(validateBookSpec(book()).spec.sections[0]).toMatchObject({ shape: 'heart' });
    const bad = validateBookSpec(book({ shape: 'moon' as never }));
    expect(bad.issues[0]!.path).toBe('sections[0].shape');
    expect('shape' in bad.spec.sections[0]!).toBe(false);
    expect(bad.spec.specVersion).toBe(defaultBookSpec().specVersion);
  });

  it('pass the shape to the puzzles, and leave rectangular ones exactly as they were', () => {
    const { shape: _, ...rectangle } = section();
    const plain = planJobs(layoutBook({ ...book(), sections: [rectangle] })).items;
    expect(plain.every((item) => !('shape' in item.options))).toBe(true);
    expect(planJobs(layoutBook(book())).items).toEqual(plain.map((item) => ({ ...item, options: { ...item.options, shape: 'heart' } })));
  });

  it('refuse a size that can’t show the shape, at the size field, without changing it', () => {
    for (const [size, words] of [
      [{ cols: 8, rows: 10 }, 'at least 11 × 11'],
      [{ cols: 11, rows: 18 }, 'one and a half times'],
    ] as const) {
      const spec = book({ size });
      const [issue, ...rest] = errors(spec);
      expect(rest).toEqual([]);
      expect(issue).toMatchObject({ code: 'maze-shape', path: 'sections[0].size' });
      expect(issue!.message).toContain(words);
      expect(issue!.message).toContain('rectangle');
      const layout = layoutBook(spec);
      expect(autoFit(layout.spec, bookLimits(layout)).spec.sections[0]).toMatchObject({ size, shape: 'heart' });
      expect(planJobs(layout).ok).toBe(false);
    }
  });

  it('are not shrunk into a size their shape can’t take when the page is too small', () => {
    const spec = book({ audience: 'kids', shape: 'star', size: { cols: 14, rows: 16 }, perPage: 4 });
    const layout = layoutBook(spec);
    const fitted = autoFit(layout.spec, bookLimits(layout)).spec.sections[0] as MazeSectionSpec;
    expect(fitted.size).toEqual({ cols: 14, rows: 16 });
    expect(errors({ ...spec, sections: [fitted] }).length).toBeGreaterThan(0);
  });

  it('say to change the page, not the size, when the page can’t hold the shape', () => {
    const spec = book({ audience: 'kids', size: { cols: 8, rows: 10 }, perPage: 2 });
    const [issue] = errors(spec);
    expect(issue).toMatchObject({ code: 'maze-shape', path: 'sections[0].size' });
    expect(issue!.message).toMatch(/at most 8 × \d+ squares at 2 per page/);
    expect(issue!.message).toContain('fewer mazes per page');
    expect(issue!.message).not.toContain('Choose a larger size');
    expect(errors({ ...spec, sections: [section({ audience: 'kids', perPage: 1 })] })).toEqual([]);
  });

  it('only suggest changes that would make room for the shape', () => {
    const message = (spec: BookSpec) => errors(spec).find((i) => i.code === 'maze-shape')!.message;
    // 1 per page already: no “fewer mazes per page”.
    const one = message(book({ audience: 'kids', size: { cols: 9, rows: 12 }, perPage: 1 }, { trim: '5x8' }));
    expect(one).not.toContain('fewer mazes per page');
    expect(one).toContain('a larger trim size');
    expect(one).toContain('Adults');
    // Already on Adults: not suggested.
    const adults = message(book({ audience: 'adults', shape: 'star', size: { cols: 14, rows: 16 }, perPage: 4 }, { trim: '5x8', largePrint: true }));
    expect(adults).not.toContain('Adults');
    // The page holds the shape: the size is what to change.
    const size = message(book({ audience: 'kids', size: { cols: 5, rows: 13 }, perPage: 1 }, { trim: '5.5x8.5', largePrint: true }));
    expect(size).toContain('size within');
    expect(size).not.toMatch(/trim|per page\.|Adults/);
  });

  it('export every offered shape, on a small and a large trim, one and several per page', async () => {
    const sections = SHAPE_IDS.map((shape, i) => section({ id: `s${i + 1}`, shape, count: 4, perPage: i % 2 ? 2 : 1, audience: 'adults', size: { cols: 13, rows: 15 }, endpoints: i % 2 ? 'corners' : 'farthest', algorithm: i % 2 ? 'prim' : 'wilson' }));
    for (const [trim, largePrint] of [
      ['8.5x11', false],
      ['6x9', true],
    ] as const) {
      const spec = { ...defaultBookSpec(), trim, largePrint, sections };
      expect(errors(spec)).toEqual([]);
      const result = await exportBookBytes({ spec, wordLists: {}, creationDate: '2026-10-29T00:00:00.000Z' }, { loadFonts: localFonts });
      expect(result.bytes.length).toBeGreaterThan(10_000);
    }
  }, 60_000);
});
