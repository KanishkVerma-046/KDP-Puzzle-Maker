import { describe, expect, it } from 'vitest';
import { formatDimensions, formatLength, formatPages, inToMm, inToPt, mmToIn, NBSP, nbspUnits, ptToIn, withArticle, withUnit } from './units';

// Expected strings spell the no-break space out: a typed space would hide a regression.
const nb = (text: string) => text.replaceAll('~', '\u00A0');

describe('unit conversion', () => {
  it('converts inches to points at 72 per inch and back', () => {
    expect(inToPt(1)).toBe(72);
    expect(inToPt(8.5)).toBe(612);
    expect(ptToIn(648)).toBe(9);
  });

  it('converts inches to millimetres at 25.4 per inch and back', () => {
    expect(inToMm(1)).toBe(25.4);
    expect(mmToIn(127)).toBe(5);
  });

  it('keeps full precision (no rounding in conversions)', () => {
    expect(inToPt(0.27024)).toBeCloseTo(19.45728, 10);
    expect(inToMm(0.002252)).toBeCloseTo(0.0572008, 10);
  });
});

describe('formatLength()', () => {
  it('rounds inches to 3 decimals and drops trailing zeros', () => {
    expect(formatLength(0.27024)).toBe(nb('0.27~in'));
    expect(formatLength(12.52024)).toBe(nb('12.52~in'));
    expect(formatLength(0.375)).toBe(nb('0.375~in'));
    expect(formatLength(9.25)).toBe(nb('9.25~in'));
  });

  it('formats millimetres and points from an inch value', () => {
    expect(formatLength(0.125, { unit: 'mm' })).toBe(nb('3.18~mm'));
    expect(formatLength(0.5, { unit: 'pt' })).toBe(nb('36~pt'));
  });

  it('takes an explicit number of decimals', () => {
    expect(formatLength(0.27024, { decimals: 4 })).toBe(nb('0.2702~in'));
    expect(formatLength(0.27024, { decimals: 0 })).toBe(nb('0~in'));
  });

  it('rounds halves up without binary drift', () => {
    expect(formatLength(1.0005)).toBe(nb('1.001~in'));
    expect(formatLength(0.0625, { decimals: 3 })).toBe(nb('0.063~in'));
  });
});

describe('unit spacing', () => {
  it('joins every value to its unit with a no-break space (U+00A0)', () => {
    expect(NBSP).toBe('\u00A0');
    expect(withUnit(0.4, 'in')).toBe('0.4\u00A0in');
    expect(withUnit(16, 'pt')).toBe('16\u00A0pt');
    expect(formatLength(0.27024)).toBe('0.27\u00A0in');
    expect(formatPages(120)).toBe('120\u00A0pages');
    expect(formatPages(1)).toBe('1\u00A0page');
  });

  it('keeps a size together up to the ×, so it can only break after it', () => {
    expect(formatDimensions(6, 9, 'in')).toBe('6\u00A0× 9\u00A0in');
    expect(formatDimensions('12.5202', '9.25', 'in')).toBe(nb('12.5202~× 9.25~in'));
  });

  it('reads a size with its article: a 6 × 9 in, an 8.5 × 11 in', () => {
    expect(withArticle(formatDimensions(6, 9, 'in'))).toBe('a 6\u00A0× 9\u00A0in');
    expect(withArticle(formatDimensions(8.5, 11, 'in'))).toBe('an 8.5\u00A0× 11\u00A0in');
    expect(withArticle(formatDimensions(8.25, 6, 'in'))).toBe('an 8.25\u00A0× 6\u00A0in');
    expect(withArticle('A4')).toBe('an A4');
    expect(withArticle('Letter')).toBe('a Letter');
    expect(withArticle('110')).toBe('a 110');
  });

  it('fixes typed prose: values and units, and sizes', () => {
    expect(nbspUnits('A 6 × 9 in book of 120 pages, squares of 0.4 in and text at 16 pt.')).toBe(
      nb('A 6~× 9~in book of 120~pages, squares of 0.4~in and text at 16~pt.'),
    );
    expect(nbspUnits('2550 × 3300 px at 300 DPI, under 650 MB, 3.18 mm')).toBe(nb('2550~× 3300~px at 300~DPI, under 650~MB, 3.18~mm'));
  });

  it('leaves words that only look like units alone', () => {
    expect(nbspUnits('Pages in the book: inside, pts and mmm.')).toBe('Pages in the book: inside, pts and mmm.');
    expect(nbspUnits('page 3 in')).toBe(nb('page 3~in'));
    expect(nbspUnits('5 inches')).toBe('5 inches');
    expect(nbspUnits('A 15 × 15 grid')).toBe('A 15 × 15 grid');
  });

  it('can join a unit to a value that came before the text (an MDX expression)', () => {
    expect(nbspUnits(' in wide', { afterValue: true })).toBe(nb('~in wide'));
    expect(nbspUnits(' × ', { afterValue: true })).toBe(nb('~× '));
    expect(nbspUnits(' pages, and 0.5 in', { afterValue: true })).toBe(nb('~pages, and 0.5~in'));
    expect(nbspUnits(' in wide')).toBe(' in wide');
    expect(nbspUnits(' and more', { afterValue: true })).toBe(' and more');
  });
});
