import { describe, expect, it } from 'vitest';
import { BARCODE, COVER, coverSize, getTrim, pageLimitsFor, spineWidth } from '@lib/kdp';
import { BOOK_DEFAULTS, parseBookSearch, type BookSettings } from './book';
import {
  barcodeGuide,
  calculateCover,
  coverAnnouncement,
  coverPixels,
  coverSearch,
  coverSummary,
  coverTableRows,
  formatSize,
  TABLE_TRIMS,
} from './cover';

const P = 10;
const settings = (overrides: Partial<BookSettings> = {}): BookSettings => ({ ...BOOK_DEFAULTS, ...overrides });
const ok = (value: BookSettings) => {
  const outcome = calculateCover(value);
  if (!outcome.ok) throw new Error(outcome.message);
  return outcome.result;
};

describe('coverSearch', () => {
  it('writes trim, pages and paper in that order', () => {
    expect(coverSearch(settings())).toBe('?trim=6x9&pages=120&paper=white');
    expect(coverSearch(settings({ units: 'mm' }))).toBe('?trim=6x9&pages=120&paper=white&units=mm');
  });

  it('round-trips through parseBookSearch', () => {
    const value = settings({ trim: '8.5x11', pages: '151', paper: 'black-cream', units: 'mm' });
    expect(parseBookSearch(coverSearch(value))).toEqual(value);
  });
});

describe('calculateCover', () => {
  it('worked example 1: 6 × 9, 120 pages, white → 12.52024 × 9.25 in', () => {
    const result = ok(settings({ trim: '6x9', pages: '120', paper: 'black-white' }));
    expect(result.layout.width).toBeCloseTo(12.52024, P);
    expect(result.layout.height).toBeCloseTo(9.25, P);
    expect(result.layout.spineWidth).toBeCloseTo(0.27024, P);
    expect(result.pixels).toEqual({ width: 3757, height: 2775 });
  });

  it('worked example 2: 8.5 × 11, 100 pages, cream → 17.5 × 11.25 in', () => {
    const result = ok(settings({ trim: '8.5x11', pages: '100', paper: 'black-cream' }));
    expect(result.layout.width).toBeCloseTo(17.5, P);
    expect(result.layout.height).toBeCloseTo(11.25, P);
    expect(result.pixels).toEqual({ width: 5250, height: 3375 });
  });

  it('places the panels left to right: bleed, back, spine, front, bleed', () => {
    const { layout } = ok(settings({ trim: '5x8', pages: '200', paper: 'black-cream' }));
    expect(layout.back).toEqual({ x: COVER.bleed, width: 5 });
    expect(layout.spine.x).toBeCloseTo(COVER.bleed + 5, P);
    expect(layout.spine.width).toBeCloseTo(0.5, P);
    expect(layout.front.x).toBeCloseTo(COVER.bleed + 5.5, P);
    expect(layout.front.x + layout.front.width + COVER.bleed).toBeCloseTo(layout.width, P);
  });

  it('is the same layout coverSize() gives for the printed page count', () => {
    const result = ok(settings({ trim: '8x10', pages: '149', paper: 'black-cream' }));
    expect(result.printedPages).toBe(150);
    expect(result.addedBlankPages).toBe(1);
    expect(result.layout).toEqual(coverSize({ trim: getTrim('8x10'), pageCount: 150, paper: 'black-cream' }));
    expect(result.limits).toEqual(pageLimitsFor(getTrim('8x10'), 'black-cream'));
  });

  it('gives the spine text width inside the clearance, or null below the minimum', () => {
    expect(ok(settings({ pages: '120' })).spineTextWidth).toBeCloseTo(spineWidth(120, 'black-white') - 0.125, P);
    expect(ok(settings({ pages: '78' })).spineTextWidth).toBeNull();
  });

  it('reports out-of-range page counts with the limits, as the spine calculator does', () => {
    expect(calculateCover(settings({ trim: '8.5x11', pages: '600' }))).toEqual({
      ok: false,
      field: 'pages',
      message: 'KDP allows at most 590\u00A0pages for 8.5\u00A0× 11\u00A0in on black ink, white paper. It allows 24 to 590.',
    });
    expect(calculateCover(settings({ pages: '' }))).toMatchObject({ ok: false, field: 'pages' });
  });
});

describe('coverPixels', () => {
  it('rounds up to whole pixels at 300 DPI, so the canvas is never smaller than the cover', () => {
    expect(coverPixels(12.52024)).toBe(3757); // 3756.072
    expect(coverPixels(9.25)).toBe(2775);
  });

  it('ignores floating-point noise when the size is a whole number of pixels', () => {
    expect(0.1 + 0.2).not.toBe(0.3);
    expect(coverPixels(0.1 + 0.2)).toBe(90);
  });
});

describe('barcodeGuide', () => {
  it('puts the 2 × 1.2 in box in the lower right of the back cover, inside the safe zone', () => {
    const { layout } = ok(settings());
    const box = barcodeGuide(layout);
    const safe = layout.safeZones.back;
    expect(box.width).toBe(BARCODE.width);
    expect(box.height).toBe(BARCODE.height);
    expect(box.x + box.width).toBeCloseTo(safe.x + safe.width, P);
    expect(box.y).toBeCloseTo(safe.y, P);
  });
});

describe('formatSize', () => {
  it('writes width × height in one unit', () => {
    expect(formatSize(12.52024, 9.25, 'in')).toBe('12.5202\u00A0× 9.25\u00A0in');
    expect(formatSize(12.52024, 9.25, 'mm')).toBe('318.01\u00A0× 234.95\u00A0mm');
  });
});

describe('coverSummary', () => {
  it('is a short plain-text summary with a link back to the settings', () => {
    const value = settings();
    const lines = coverSummary(ok(value), value, 'https://example.com/kdp-cover-calculator').split('\n');
    expect(lines).toEqual([
      'Full cover: 12.5202\u00A0× 9.25\u00A0in (318.01\u00A0× 234.95\u00A0mm), 3757\u00A0× 2775\u00A0px at 300\u00A0DPI',
      'Back and front cover: 6\u00A0× 9\u00A0in each. Spine: 0.2702\u00A0× 9\u00A0in. Bleed: 0.125\u00A0in on each outside edge',
      'Spine text: allowed, 0.1452\u00A0in wide after the 0.0625\u00A0in clearance on each side',
      'Barcode: KDP adds a 2\u00A0× 1.2\u00A0in box in the lower right of the back cover',
      'Book: 120\u00A0pages, 6\u00A0× 9\u00A0in, black ink, white paper',
      'https://example.com/kdp-cover-calculator?trim=6x9&pages=120&paper=white',
    ]);
  });

  it('leads with the chosen unit and says when spine text is not allowed', () => {
    const value = settings({ pages: '41', units: 'mm' });
    const lines = coverSummary(ok(value), value, 'https://example.com/x').split('\n');
    expect(lines[0]).toMatch(/^Full cover: [\d.]+\u00A0× 234.95\u00A0mm \([\d.]+\u00A0× 9.25\u00A0in\)/);
    expect(lines[2]).toBe('Spine text: not allowed below 79\u00A0pages');
    expect(lines[4]).toBe('Book: 41\u00A0pages (printed as 42), 6\u00A0× 9\u00A0in, black ink, white paper');
  });
});

describe('coverAnnouncement', () => {
  it('reads out the cover size, spine width and spine text rule', () => {
    expect(coverAnnouncement(calculateCover(settings()), 'in')).toBe(
      'Cover 12.5202\u00A0× 9.25\u00A0in, spine 0.2702\u00A0in. Spine text allowed.',
    );
  });

  it('mentions the rounding for odd counts and reads out errors', () => {
    expect(coverAnnouncement(calculateCover(settings({ pages: '121' })), 'in')).toMatch(/ for 122\u00A0pages\./);
    expect(coverAnnouncement(calculateCover(settings({ pages: 'x' })), 'in')).toBe(
      'Enter a whole number of pages, such as 120.',
    );
  });
});

describe('coverTableRows', () => {
  it('covers the common puzzle trims at a few page counts', () => {
    const rows = coverTableRows();
    expect([...new Set(rows.map((r) => r.trim.id))]).toEqual(TABLE_TRIMS);
    expect(rows.length).toBeGreaterThanOrEqual(TABLE_TRIMS.length * 3);
  });

  it('matches coverSize() for white and cream on every row', () => {
    for (const row of coverTableRows()) {
      const size = (paper: 'black-white' | 'black-cream') => coverSize({ trim: row.trim, pageCount: row.pages, paper });
      expect(row.white).toBeCloseTo(size('black-white').width, P);
      expect(row.cream).toBeCloseTo(size('black-cream').width, P);
      expect(row.height).toBeCloseTo(size('black-white').height, P);
    }
  });
});
