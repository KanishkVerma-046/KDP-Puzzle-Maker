import { describe, expect, it } from 'vitest';
import { loadWordLists } from '@lib/wordlists/catalog';
import { bookThemeIds } from './export';
import { layoutBook } from './layout';
import { bookLimits } from './limits';
import { BOOK_PRESET_IDS, bookPreset, isBookPresetId, presetFromSearch } from './presets';
import { serializeSpec } from './spec';

const wordLists = Object.fromEntries(loadWordLists().map((l) => [l.id, { title: l.title, words: l.words }]));

describe('book presets', () => {
  it.each(BOOK_PRESET_IDS)('%s lays out with no blocking issues, from lists that exist', (id) => {
    const preset = bookPreset(id)!;
    expect(preset.id).toBe(id);
    for (const theme of bookThemeIds(preset.spec)) expect(wordLists[theme], theme).toBeDefined();
    const layout = layoutBook(preset.spec, { wordLists });
    expect(layout.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(layout.pageCount % 2).toBe(0);
    const [section] = preset.spec.sections;
    expect(layout.pageCount).toBeGreaterThan(section!.count / section!.perPage);
  });

  it('sudoku: 120 puzzles on 8.5 × 11, easy to hard, two a page, solutions at the back (T20)', () => {
    const { spec } = bookPreset('sudoku')!;
    expect(spec.trim).toBe('8.5x11');
    expect(spec.solutions.include).toBe(true);
    expect(spec.sections).toEqual([expect.objectContaining({ type: 'sudoku', count: 120, perPage: 2, difficulty: { easy: 34, medium: 33, hard: 33 }, order: 'easiest-first' })]);
    const layout = layoutBook(spec, { wordLists });
    const solutions = layout.pages.filter((p) => p.kind === 'solutions');
    expect(solutions.length).toBeGreaterThan(0);
    expect(layout.pages.indexOf(solutions[0]!)).toBeGreaterThan(layout.pages.findLastIndex((p) => p.kind === 'puzzles'));
  });

  it('large-print-word-search: 100 large-print word searches on 8.5 × 11 over the seniors themes, compact answers, no notes pages (T21)', () => {
    const { spec } = bookPreset('large-print-word-search')!;
    expect(spec).toMatchObject({ trim: '8.5x11', largePrint: true, largePrintAnswers: 'compact', blankPageStyle: 'blank' });
    expect(spec.solutions.include).toBe(true);
    const [section] = spec.sections;
    expect(spec.sections).toHaveLength(1);
    expect(section).toMatchObject({ type: 'wordsearch', count: 100, words: { source: 'themes', themes: ['nostalgia', 'birds', 'garden', 'travel', 'music'] } });
    const layout = layoutBook(spec, { wordLists });
    expect(layout.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(layout.pages.some((p) => p.kind === 'solutions')).toBe(true);
  });

  it('kids-mazes: 8.5 × 11, kids’ squares, easy to hard, two a page where they fit, solutions at the back (T22)', () => {
    const { spec } = bookPreset('kids-mazes')!;
    expect(spec.trim).toBe('8.5x11');
    expect(spec.solutions.include).toBe(true);
    // The printable mazes hub's seller block quotes these counts: 90 mazes, 40 easy, 30 medium, 20 hard.
    expect(spec.sections.map((s) => (s.type === 'maze' ? [s.audience, s.difficulty, s.perPage, s.count] : s.type))).toEqual([
      ['kids', 'easy', 2, 40],
      ['kids', 'medium', 1, 30],
      ['kids', 'hard', 1, 20],
    ]);
    const layout = layoutBook(spec, { wordLists });
    expect(layout.issues.filter((i) => i.severity === 'error')).toEqual([]);
    // Two a page where they fit: medium and hard kids' mazes are too wide for two side by side.
    const limits = bookLimits(layout, { wordLists });
    spec.sections.forEach((section, s) => {
      if (section.type !== 'maze') throw new Error(section.type);
      expect(limits.sections[s]!.perPage, section.id).toContain(section.perPage);
      if (section.perPage === 1) {
        const twoUp = { ...spec, sections: spec.sections.map((x, i) => (i === s ? { ...x, perPage: 2 as const } : x)) };
        expect(bookLimits(layoutBook(twoUp, { wordLists }), { wordLists }).sections[s]!.maxMaze!.cols, section.id).toBeLessThan(section.size.cols);
      }
    });
    const solutions = layout.pages.filter((p) => p.kind === 'solutions');
    expect(solutions.length).toBeGreaterThan(0);
    expect(layout.pages.indexOf(solutions[0]!)).toBeGreaterThan(layout.pages.findLastIndex((p) => p.kind === 'puzzles'));
  });

  it('valentines: 40 medium 15 × 15 word searches from the Valentine list (R01)', () => {
    const { name, spec } = bookPreset('valentines')!;
    expect(name).toBe('the Valentine’s word search book');
    expect(spec.title).toBe('Valentine’s Day Word Search');
    expect(spec.solutions.include).toBe(true);
    expect(spec.sections).toEqual([
      expect.objectContaining({ type: 'wordsearch', count: 40, gridSize: 15, wordsPerPuzzle: 15, difficulty: 'medium', words: { source: 'themes', themes: ['valentines'] } }),
    ]);
    expect(presetFromSearch('?preset=valentines')).toBe('valentines');
  });

  it('st-patricks: 40 medium 15 × 15 word searches from the St. Patrick’s list (R02)', () => {
    const { name, spec } = bookPreset('st-patricks')!;
    expect(name).toBe('the St. Patrick’s Day word search book');
    expect(spec.title).toBe('St. Patrick’s Day Word Search');
    expect(spec.solutions.include).toBe(true);
    expect(spec.sections).toEqual([
      expect.objectContaining({ type: 'wordsearch', count: 40, gridSize: 15, wordsPerPuzzle: 15, difficulty: 'medium', words: { source: 'themes', themes: ['st-patricks'] } }),
    ]);
    expect(presetFromSearch('?preset=st-patricks')).toBe('st-patricks');
  });

  it('easter: 40 medium 15 × 15 word searches from the Easter list (R03)', () => {
    const { name, spec } = bookPreset('easter')!;
    expect(name).toBe('the Easter word search book');
    expect(spec.title).toBe('Easter Word Search');
    expect(spec.solutions.include).toBe(true);
    expect(spec.sections).toEqual([
      expect.objectContaining({ type: 'wordsearch', count: 40, gridSize: 15, wordsPerPuzzle: 15, difficulty: 'medium', words: { source: 'themes', themes: ['easter'] } }),
    ]);
    expect(presetFromSearch('?preset=easter')).toBe('easter');
  });

  it('round-trips as a settings file and hands out a fresh copy each time', () => {
    const a = bookPreset('christmas')!;
    a.spec.sections[0]!.count = 1;
    expect(bookPreset('christmas')!.spec.sections[0]!.count).toBe(60);
    expect(JSON.parse(serializeSpec(bookPreset('thanksgiving')!.spec))).toEqual(JSON.parse(serializeSpec(bookPreset('thanksgiving')!.spec)));
  });

  it('accepts only known ids', () => {
    expect(isBookPresetId('christmas')).toBe(true);
    for (const id of ['Christmas', 'halloween', '', null, '__proto__', 'toString']) {
      expect(isBookPresetId(id), String(id)).toBe(false);
      expect(bookPreset(id)).toBeNull();
    }
    expect(presetFromSearch('?preset=thanksgiving')).toBe('thanksgiving');
    expect(presetFromSearch('?preset=halloween')).toBeNull();
    expect(presetFromSearch('')).toBeNull();
  });
});
