import { describe, expect, it } from 'vitest';
import { getTrim, pageLimitsFor } from '@lib/kdp';
import { BOOK_DEFAULTS, bookSearch, checkBook, formatWidth, otherUnit, parseBookSearch, type BookSettings } from './book';

const settings = (overrides: Partial<BookSettings> = {}): BookSettings => ({ ...BOOK_DEFAULTS, ...overrides });

describe('bookSearch', () => {
  it('writes pages, paper and trim by default', () => {
    expect(bookSearch(settings())).toBe('?pages=120&paper=white&trim=6x9');
  });

  it('writes the parameters in the order given, units last', () => {
    expect(bookSearch(settings({ units: 'mm' }), ['trim', 'pages', 'paper'])).toBe(
      '?trim=6x9&pages=120&paper=white&units=mm',
    );
  });

  it('round-trips through parseBookSearch in any order', () => {
    const value = settings({ pages: '301', paper: 'black-cream', trim: '8x10', units: 'mm' });
    expect(parseBookSearch(bookSearch(value, ['trim', 'pages', 'paper']))).toEqual(value);
  });
});

describe('checkBook', () => {
  it('returns the printed (even) page count, blank pages added and the limits', () => {
    expect(checkBook(settings({ pages: ' 121 ' }))).toEqual({
      ok: true,
      pages: 121,
      printedPages: 122,
      addedBlankPages: 1,
      limits: pageLimitsFor(getTrim('6x9'), 'black-white'),
    });
  });

  it('reports the field and a message naming the limits', () => {
    const outcome = checkBook(settings({ pages: '10', trim: '8.5x11', paper: 'black-cream' }));
    expect(outcome).toEqual({
      ok: false,
      field: 'pages',
      message: 'KDP needs at least 24\u00A0pages for 8.5\u00A0× 11\u00A0in on black ink, cream paper. It allows 24 to 550.',
    });
  });

  it('points at the paper when the trim does not offer it', () => {
    const outcome = checkBook(settings({ trim: '8.27x11.69', paper: 'standard-color' }));
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.field).toBe('paper');
  });
});

describe('formatWidth and otherUnit', () => {
  it('formats inches to 4 decimals and millimetres to 2', () => {
    expect(formatWidth(12.52024, 'in')).toBe('12.5202\u00A0in');
    expect(formatWidth(12.52024, 'mm')).toBe('318.01\u00A0mm');
  });

  it('swaps inches and millimetres', () => {
    expect(otherUnit('in')).toBe('mm');
    expect(otherUnit('mm')).toBe('in');
  });
});
