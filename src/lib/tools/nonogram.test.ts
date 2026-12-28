import { describe, expect, it } from 'vitest';
import { countProblem, fitProblem, fits, NONOGRAM_DEFAULTS, nonogramJobItems, nonogramSearch, parseNonogramSearch, pdfFileName, pictureCount, sizeOptions } from './nonogram';
import { nonogramPages } from './nonogram-page';
import { generateNonogram } from '@lib/puzzles';

const d = NONOGRAM_DEFAULTS;

describe('nonogram maker settings', () => {
  it('round-trips through the URL, without the title', () => {
    const s = { ...d, source: 'random' as const, size: 15 as const, puzzles: 9, perPage: 2 as const, largePrint: true, seed: 5 };
    expect(parseNonogramSearch(nonogramSearch({ ...s, title: 'Secret' }))).toEqual(s);
    expect(nonogramSearch({ ...s, title: 'Secret' })).not.toContain('Secret');
    expect(parseNonogramSearch('?size=12&source=cats&puzzles=999&per=5')).toEqual(d);
  });

  it('says when there are fewer pictures than puzzles, and repeats none', () => {
    const most = pictureCount(20);
    expect(countProblem({ ...d, size: 20, puzzles: most })).toBeNull();
    expect(countProblem({ ...d, size: 20, puzzles: most + 1 })).toContain(`There are ${most} pictures`);
    expect(countProblem({ ...d, size: 20, puzzles: 50, source: 'random' })).toBeNull();
    const ids = nonogramJobItems({ ...d, size: 20, puzzles: most }).map((item, i) => generateNonogram({ ...item.options, seed: i }).picture);
    expect(new Set(ids).size).toBe(most);
  });

  it('refuses what doesn’t fit, naming a change that does', () => {
    const s = { ...d, size: 20 as const, largePrint: true };
    expect(fits(s)).toBe(false);
    expect(fitProblem(s)).toBe('These puzzles don’t fit the page. Choose the 15\u00a0×\u00a015 grid or large print off.');
    expect(sizeOptions({ ...d, largePrint: true }).map((o) => o.disabled)).toEqual([false, false, true]);
  });

  it('names the file from the title', () => {
    expect(pdfFileName('Easter nonograms')).toBe('easter-nonograms.pdf');
    expect(pdfFileName('')).toBe('nonograms.pdf');
  });

  it('draws puzzle pages then answer pages', () => {
    const results = [generateNonogram({ picture: 'heart', seed: 1 }), generateNonogram({ picture: 'house', seed: 1 }), generateNonogram({ picture: 'key', seed: 1 })];
    const made = nonogramPages({ results, perPage: 2, largePrint: false, pageSize: 'letter', credit: null, title: 'T' });
    expect(made.ok && [made.pages.puzzle.length, made.pages.answer.length]).toEqual([2, 2]);
  });
});
