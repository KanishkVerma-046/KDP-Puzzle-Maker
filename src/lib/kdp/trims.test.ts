import { describe, expect, it } from 'vitest';
import type { TrimSize } from './data';
import { getInkPaper, getTrim, normalizePageCount, pageLimitsFor, pageRangeFor } from './trims';

const sixByNine = getTrim('6x9');

describe('getTrim() / getInkPaper()', () => {
  it('looks up trims and ink/paper types by id', () => {
    expect(sixByNine).toMatchObject({ width: 6, height: 9, large: false, binding: 'paperback' });
    expect(getTrim('8.5x11')).toMatchObject({ width: 8.5, height: 11, large: true });
    expect(getInkPaper('black-cream').spinePerPage).toBe(0.0025);
  });

  it('throws on unknown ids, listing the known ones', () => {
    expect(() => getTrim('9x12')).toThrow(/Unknown trim size "9x12".*6x9/);
    expect(() => getInkPaper('sepia' as never)).toThrow(/Unknown ink and paper type "sepia".*black-white/);
  });
});

describe('pageLimitsFor()', () => {
  it('returns the limits, or null where the combination is not offered', () => {
    expect(pageLimitsFor(getTrim('8.5x11'), 'black-cream')).toEqual({ min: 24, max: 550 });
    expect(pageLimitsFor(getTrim('6x9'), 'standard-color')).toEqual({ min: 72, max: 600 });
    expect(pageLimitsFor(getTrim('8.27x11.69'), 'standard-color')).toBeNull();
  });
});

describe('normalizePageCount()', () => {
  it('keeps an even count as is', () => {
    expect(normalizePageCount(120, sixByNine, 'black-white')).toEqual({ pageCount: 120, addedBlankPages: 0 });
    expect(normalizePageCount(24, sixByNine, 'black-white')).toEqual({ pageCount: 24, addedBlankPages: 0 });
  });

  it('rounds an odd count up to even and reports the added blank page', () => {
    expect(normalizePageCount(121, sixByNine, 'black-white')).toEqual({ pageCount: 122, addedBlankPages: 1 });
    expect(normalizePageCount(827, sixByNine, 'black-white')).toEqual({ pageCount: 828, addedBlankPages: 1 });
  });

  it('accepts the exact maximum for the trim and paper', () => {
    expect(normalizePageCount(590, getTrim('8.5x11'), 'black-white').pageCount).toBe(590);
    expect(normalizePageCount(550, getTrim('8.5x11'), 'black-cream').pageCount).toBe(550);
  });

  it('throws below the minimum, naming the limits', () => {
    expect(() => normalizePageCount(23, sixByNine, 'black-white')).toThrow(
      'Page count 23 is below the minimum of 24 for 6\u00A0× 9\u00A0in with black ink, white paper (KDP allows 24–828\u00A0pages).',
    );
    expect(() => normalizePageCount(70, sixByNine, 'standard-color')).toThrow(/minimum of 72.*72–600\u00A0pages/);
  });

  it('throws above the maximum for that trim and paper, naming the limits', () => {
    expect(() => normalizePageCount(552, getTrim('8.5x11'), 'black-cream')).toThrow(
      'Page count 552 is above the maximum of 550 for 8.5\u00A0× 11\u00A0in with black ink, cream paper (KDP allows 24–550\u00A0pages).',
    );
    // 829 rounds up to 830, which is over 828.
    expect(() => normalizePageCount(829, sixByNine, 'black-white')).toThrow(/above the maximum of 828/);
  });

  it('rejects a paper/ink the trim does not allow', () => {
    expect(() => normalizePageCount(100, getTrim('8.27x11.69'), 'standard-color')).toThrow(
      '8.27\u00A0× 11.69\u00A0in is not available with standard colour ink, white paper.',
    );
    const noCream: TrimSize = {
      ...sixByNine,
      id: 'test-no-cream',
      label: 'Test trim',
      pageLimits: { ...sixByNine.pageLimits, 'black-cream': null },
    };
    expect(() => normalizePageCount(100, noCream, 'black-cream')).toThrow(
      'Test trim is not available with black ink, cream paper.',
    );
  });

  it('throws on a count that is not a whole number', () => {
    expect(() => normalizePageCount(100.5, sixByNine, 'black-white')).toThrow(/whole number/);
    expect(() => normalizePageCount(Number.NaN, sixByNine, 'black-white')).toThrow(/whole number/);
  });
});

describe('pageRangeFor()', () => {
  it('spans the lowest minimum and the highest maximum over the ink and paper types KDP offers', () => {
    expect(pageRangeFor(getTrim('6x9'))).toEqual({ min: 24, max: 828 });
    // Standard colour allows 600 on 8.5 × 11, more than white (590) or cream (550).
    expect(pageRangeFor(getTrim('8.5x11'))).toEqual({ min: 24, max: 600 });
    // No standard colour on A4.
    expect(pageRangeFor(getTrim('8.27x11.69'))).toEqual({ min: 24, max: 780 });
  });
});
