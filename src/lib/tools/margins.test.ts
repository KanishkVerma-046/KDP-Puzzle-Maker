import { describe, expect, it } from 'vitest';
import { contentBox, getTrim, interiorPageSize, ptToIn } from '@lib/kdp';
import {
  bandGutterText,
  calculateMargins,
  liveAreaRows,
  MARGIN_DEFAULTS,
  marginAnnouncement,
  marginSearch,
  marginSummary,
  nextStepText,
  pagesHint,
  parseMarginSearch,
  type MarginResult,
  type MarginSettings,
} from './margins';

const settings = (overrides: Partial<MarginSettings> = {}): MarginSettings => ({ ...MARGIN_DEFAULTS, ...overrides });
const EPS = 9;

function result(overrides: Partial<MarginSettings> = {}): MarginResult {
  const outcome = calculateMargins(settings(overrides));
  if (!outcome.ok) throw new Error(outcome.message);
  return outcome.result;
}

describe('marginSearch', () => {
  it('writes the trim and page count, and bleed, profile and units only when not the default', () => {
    expect(marginSearch(settings())).toBe('?margin-trim=6x9&margin-pages=120');
    expect(marginSearch(settings({ bleed: true, profile: 'minimum', units: 'mm' }))).toBe(
      '?margin-trim=6x9&margin-pages=120&margin-bleed=on&margin-profile=minimum&margin-units=mm',
    );
  });

  it("keeps the page's other parameters and replaces its own", () => {
    expect(marginSearch(settings({ trim: '8x10' }), '?ref=nav&margin-trim=5x8&margin-bleed=on')).toBe(
      '?ref=nav&margin-trim=8x10&margin-pages=120',
    );
  });

  it('leaves out a page count that is not a whole number', () => {
    expect(marginSearch(settings({ pages: '12a' }))).toBe('?margin-trim=6x9');
  });
});

describe('parseMarginSearch', () => {
  it('reads only the prefixed parameters', () => {
    expect(parseMarginSearch('?trim=8x10&pages=300&units=mm')).toEqual(MARGIN_DEFAULTS);
  });

  it('round-trips through marginSearch', () => {
    const value = settings({ trim: '8.5x11', pages: '301', bleed: true, profile: 'minimum', units: 'mm' });
    expect(parseMarginSearch(marginSearch(value, '?ref=nav'))).toEqual(value);
  });

  it('falls back to the default for each invalid value on its own', () => {
    expect(
      parseMarginSearch(
        '?margin-trim=7x7&margin-pages=12345&margin-bleed=yes&margin-profile=wide&margin-units=cm',
      ),
    ).toEqual(MARGIN_DEFAULTS);
    expect(parseMarginSearch('?margin-trim=5x8&margin-pages=abc')).toEqual(settings({ trim: '5x8' }));
    expect(parseMarginSearch('?margin-pages=0120')).toEqual(settings({ pages: '120' }));
  });
});

describe('calculateMargins', () => {
  it('gives both profiles, with the chosen one recorded', () => {
    const r = result();
    expect(r.profile).toBe('recommended');
    expect(r.margins.minimum).toEqual({ top: 0.25, bottom: 0.25, outside: 0.25, inside: 0.375 });
    expect(r.margins.recommended).toEqual({ top: 0.5, bottom: 0.5, outside: 0.5, inside: 0.5 });
    expect(r.range).toEqual({ min: 24, max: 828 });
  });

  it('rounds an odd page count up to even before choosing the gutter band', () => {
    const r = result({ pages: '149' });
    expect(r).toMatchObject({ pages: 149, printedPages: 150, addedBlankPages: 1 });
    expect(r.band).toMatchObject({ minPages: 24, maxPages: 150 });
  });

  it.each([
    { bleed: false, profile: 'minimum' },
    { bleed: false, profile: 'recommended' },
    { bleed: true, profile: 'minimum' },
    { bleed: true, profile: 'recommended' },
  ] as const)('live area matches contentBox() on both page sides (bleed $bleed, $profile)', ({ bleed, profile }) => {
    const r = result({ trim: '8.5x11', pages: '200', bleed, profile });
    const page = interiorPageSize(getTrim('8.5x11'), { bleed });
    expect(r.pageSize).toEqual(page);
    for (const [side, pageNumber] of [
      ['right', 1],
      ['left', 2],
    ] as const) {
      const box = contentBox({ trim: getTrim('8.5x11'), pageCount: 200, pageNumber, bleed, profile });
      expect(r.live[side].x).toBeCloseTo(ptToIn(box.x), EPS);
      expect(r.live[side].y).toBeCloseTo(ptToIn(box.y), EPS);
      expect(r.live[side].width).toBeCloseTo(ptToIn(box.width), EPS);
      expect(r.live[side].height).toBeCloseTo(ptToIn(box.height), EPS);
    }
    const m = r.margins[profile];
    // Right-hand pages have the gutter on the left; left-hand pages are the mirror image.
    expect(r.live.right.x).toBeCloseTo(m.inside, EPS);
    expect(r.live.left.x).toBeCloseTo(m.outside, EPS);
    expect(r.live.right.x + r.live.right.width + m.outside).toBeCloseTo(page.width, EPS);
    expect(r.live.left.x + r.live.left.width + m.inside).toBeCloseTo(page.width, EPS);
  });

  it('gives a 6 × 9 in live area of 5 × 8 in with recommended margins and 5 × 7.75 in with bleed', () => {
    expect(result().live.right).toMatchObject({ width: 5, height: 8 });
    const bleed = result({ bleed: true }).live.right;
    expect(bleed.width).toBeCloseTo(5, EPS);
    expect(bleed.height).toBeCloseTo(8, EPS);
    expect(result({ bleed: true, profile: 'minimum' }).live.right.width).toBeCloseTo(6.125 - 0.75, EPS);
  });

  it.each([
    ['', 'Enter the number of pages in your book.'],
    ['12.5', 'Enter a whole number of pages, such as 120.'],
    ['20', 'KDP needs at least 24\u00A0pages for a paperback. Enter 24 to 828.'],
    ['829', 'KDP prints at most 828\u00A0pages at 6\u00A0× 9\u00A0in, and fewer on some papers. Enter 24 to 828.'],
  ])('rejects %j with a message naming the limits', (pages, message) => {
    expect(calculateMargins(settings({ pages }))).toEqual({ ok: false, field: 'pages', message });
  });

  it("checks against the trim's own range, rounding odd counts up first", () => {
    expect(calculateMargins(settings({ trim: '8.5x11', pages: '599' })).ok).toBe(true);
    expect(calculateMargins(settings({ trim: '8.5x11', pages: '601' }))).toMatchObject({
      ok: false,
      message: 'KDP prints at most 600\u00A0pages at 8.5\u00A0× 11\u00A0in, and fewer on some papers. Enter 24 to 600.',
    });
  });
});

describe('next gutter step', () => {
  it.each([
    // The profile doesn't change the text: both values are always named.
    [{ pages: '150', profile: 'minimum' }, 'At 151\u00A0pages KDP’s minimum gutter becomes 0.5\u00A0in (recommended: 0.625\u00A0in).'],
    [{ pages: '150' }, 'At 151\u00A0pages KDP’s minimum gutter becomes 0.5\u00A0in (recommended: 0.625\u00A0in).'],
    [{ pages: '151', bleed: true }, 'At 301\u00A0pages KDP’s minimum gutter becomes 0.625\u00A0in (recommended: 0.75\u00A0in).'],
    [{ pages: '24', units: 'mm' }, 'At 151\u00A0pages KDP’s minimum gutter becomes 12.7\u00A0mm (recommended: 15.88\u00A0mm).'],
    [{ pages: '700', profile: 'minimum' }, 'At 701\u00A0pages KDP’s minimum gutter becomes 0.875\u00A0in (recommended: 1\u00A0in).'],
    [{ pages: '701' }, 'This is KDP’s widest gutter band.'],
    [
      { trim: '8.5x11', pages: '550' },
      '8.5\u00A0× 11\u00A0in prints at most 600\u00A0pages, so KDP’s minimum gutter can’t grow further.',
    ],
  ] as const)('%j → %s', (overrides, text) => {
    const value = settings(overrides);
    expect(nextStepText(result(value), value.units)).toBe(text);
  });

  it('names the current band’s minimum and recommended gutter', () => {
    expect(bandGutterText(result(settings()), 'in')).toBe('KDP’s minimum gutter is 0.375\u00A0in (recommended: 0.5\u00A0in).');
    expect(bandGutterText(result(settings({ pages: '200', profile: 'minimum' })), 'in')).toBe(
      'KDP’s minimum gutter is 0.5\u00A0in (recommended: 0.625\u00A0in).',
    );
  });

  it("is null when the trim can't reach the next band", () => {
    expect(result({ trim: '8.5x11', pages: '550' }).next).toBeNull();
    expect(result({ trim: '8.5x11', pages: '500' }).next).toMatchObject({ minPages: 501 });
  });
});

describe('pagesHint', () => {
  it("names the trim's range", () => {
    expect(pagesHint(getTrim('8.5x11'))).toBe(
      'KDP prints 24 to 600\u00A0pages at this trim size, depending on the paper.',
    );
  });
});

describe('marginSummary and marginAnnouncement', () => {
  it('summarises the result in plain text with a link back to the settings', () => {
    const value = settings({ pages: '151', bleed: true });
    expect(marginSummary(result(value), value, 'https://example.com/kdp-trim-sizes', '?ref=nav')).toBe(
      [
        'Recommended margins (KDP’s minimum plus an allowance): gutter (inside) 0.625\u00A0in; outside, top and bottom 0.625\u00A0in',
        'KDP minimum: gutter 0.5\u00A0in; outside, top and bottom 0.375\u00A0in',
        'Live area: 4.875\u00A0× 8\u00A0in on every page. Odd (right-hand) pages have the gutter on the left, even (left-hand) pages on the right',
        'Page size: 6.125\u00A0× 9.25\u00A0in with bleed',
        'Gutter band: 151–300\u00A0pages. KDP’s minimum gutter is 0.5\u00A0in (recommended: 0.625\u00A0in). At 301\u00A0pages KDP’s minimum gutter becomes 0.625\u00A0in (recommended: 0.75\u00A0in).',
        'Book: 151\u00A0pages (printed as 152), 6\u00A0× 9\u00A0in',
        'https://example.com/kdp-trim-sizes?ref=nav&margin-trim=6x9&margin-pages=151&margin-bleed=on',
      ].join('\n'),
    );
  });

  it('announces the chosen margins and live area, or the error', () => {
    expect(marginAnnouncement(calculateMargins(settings()), 'in')).toBe(
      'Recommended margins: gutter 0.5\u00A0in, outside, top and bottom 0.5\u00A0in. Live area 5\u00A0× 8\u00A0in.',
    );
    expect(marginAnnouncement(calculateMargins(settings({ pages: '' })), 'in')).toBe(
      'Enter the number of pages in your book.',
    );
  });
});

describe('liveAreaRows', () => {
  it('gives each common puzzle trim in the first three gutter bands, from contentBox()', () => {
    const rows = liveAreaRows();
    expect(rows.map((row) => `${row.trim.id} ${row.band.minPages}`)).toEqual([
      '8.5x11 24',
      '8.5x11 151',
      '8.5x11 301',
      '8x10 24',
      '8x10 151',
      '8x10 301',
      '6x9 24',
      '6x9 151',
      '6x9 301',
      '5x8 24',
      '5x8 151',
      '5x8 301',
    ]);
    for (const row of rows) {
      for (const profile of ['minimum', 'recommended'] as const) {
        const box = contentBox({ trim: row.trim, pageCount: row.band.minPages, pageNumber: 1, bleed: false, profile });
        expect(row[profile].width).toBeCloseTo(ptToIn(box.width), EPS);
        expect(row[profile].height).toBeCloseTo(ptToIn(box.height), EPS);
      }
    }
    expect(rows[0].minimum).toEqual({ width: 8.5 - 0.625, height: 10.5 });
  });
});
