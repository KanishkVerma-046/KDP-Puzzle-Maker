import { describe, expect, it } from 'vitest';
import { GUTTER_BANDS, PAPERBACK_TRIMS } from './data';
import {
  contentBox,
  gutterBand,
  gutterFor,
  interiorPageSize,
  MARGIN_ALLOWANCES,
  marginsFor,
  nextGutterBand,
  outsideMarginFor,
} from './margins';
import { getTrim } from './trims';
import { ptToIn } from './units';

const sixByNine = getTrim('6x9');
const EPS = 1e-9;

describe('gutterFor()', () => {
  it.each([
    [24, 0.375],
    [150, 0.375],
    [151, 0.5],
    [300, 0.5],
    [301, 0.625],
    [500, 0.625],
    [501, 0.75],
    [700, 0.75],
    [701, 0.875],
    [828, 0.875],
  ])('%i pages → %f"', (pages, gutter) => {
    expect(gutterFor(pages)).toBe(gutter);
  });

  it('throws outside 24–828 pages', () => {
    expect(() => gutterFor(23)).toThrow('No KDP gutter for 23\u00A0pages: KDP gutters cover 24–828\u00A0pages.');
    expect(() => gutterFor(829)).toThrow(/No KDP gutter for 829\u00A0pages/);
    expect(() => gutterFor(100.5)).toThrow(/whole number/);
  });
});

describe('outsideMarginFor()', () => {
  it('is 0.25" without bleed and 0.375" with bleed', () => {
    expect(outsideMarginFor({ bleed: false })).toBe(0.25);
    expect(outsideMarginFor({ bleed: true })).toBe(0.375);
  });
});

describe('interiorPageSize()', () => {
  it('is the trim size without bleed', () => {
    expect(interiorPageSize(sixByNine, { bleed: false })).toEqual({ width: 6, height: 9 });
  });

  it('adds 0.125" to the width and 0.25" to the height with bleed', () => {
    expect(interiorPageSize(sixByNine, { bleed: true })).toEqual({ width: 6.125, height: 9.25 });
    const a4 = interiorPageSize(getTrim('8.27x11.69'), { bleed: true });
    expect(a4.width).toBeCloseTo(8.395, 10);
    expect(a4.height).toBeCloseTo(11.94, 10);
  });
});

describe('marginsFor()', () => {
  it("'minimum' is exactly KDP's minimums", () => {
    expect(marginsFor({ pageCount: 120, bleed: false, profile: 'minimum' })).toEqual({
      top: 0.25,
      bottom: 0.25,
      outside: 0.25,
      inside: 0.375,
    });
    expect(marginsFor({ pageCount: 400, bleed: true, profile: 'minimum' })).toEqual({
      top: 0.375,
      bottom: 0.375,
      outside: 0.375,
      inside: 0.625,
    });
  });

  it("'recommended' (the default) adds the safety allowances", () => {
    expect(MARGIN_ALLOWANCES).toEqual({ edge: 0.25, gutter: 0.125 });
    expect(marginsFor({ pageCount: 120, bleed: false })).toEqual({
      top: 0.5,
      bottom: 0.5,
      outside: 0.5,
      inside: 0.5,
    });
    expect(marginsFor({ pageCount: 200, bleed: true, profile: 'recommended' })).toEqual({
      top: 0.625,
      bottom: 0.625,
      outside: 0.625,
      inside: 0.625,
    });
  });
});

describe('contentBox()', () => {
  it('puts the gutter on the left of odd (right-hand) pages, in points', () => {
    const box = contentBox({ trim: sixByNine, pageCount: 120, pageNumber: 1, bleed: false, profile: 'minimum' });
    expect(box.side).toBe('right');
    expect(box.x).toBeCloseTo(0.375 * 72, 9);
    expect(box.y).toBeCloseTo(0.25 * 72, 9);
    expect(box.width).toBeCloseTo((6 - 0.375 - 0.25) * 72, 9);
    expect(box.height).toBeCloseTo((9 - 0.5) * 72, 9);
  });

  it('puts the gutter on the right of even (left-hand) pages', () => {
    const box = contentBox({ trim: sixByNine, pageCount: 120, pageNumber: 2, bleed: false, profile: 'minimum' });
    expect(box.side).toBe('left');
    expect(box.x).toBeCloseTo(0.25 * 72, 9);
    expect(box.width).toBeCloseTo((6 - 0.375 - 0.25) * 72, 9);
  });

  it('mirrors odd and even pages around the page centre', () => {
    for (const bleed of [false, true]) {
      const odd = contentBox({ trim: sixByNine, pageCount: 320, pageNumber: 7, bleed });
      const even = contentBox({ trim: sixByNine, pageCount: 320, pageNumber: 8, bleed });
      const pageWidth = interiorPageSize(sixByNine, { bleed }).width * 72;
      expect(even.x).toBeCloseTo(pageWidth - (odd.x + odd.width), 9);
      expect(even.width).toBeCloseTo(odd.width, 9);
      expect(even.y).toBeCloseTo(odd.y, 9);
      expect(even.height).toBeCloseTo(odd.height, 9);
    }
  });

  it('measures margins from the bleed page edge when bleed is on', () => {
    const box = contentBox({ trim: sixByNine, pageCount: 120, pageNumber: 1, bleed: true, profile: 'minimum' });
    expect(box.x).toBeCloseTo(0.375 * 72, 9);
    expect(box.y).toBeCloseTo(0.375 * 72, 9);
    expect(box.width).toBeCloseTo((6.125 - 0.375 - 0.375) * 72, 9);
    expect(box.height).toBeCloseTo((9.25 - 0.75) * 72, 9);
  });

  it('defaults to the recommended profile and reports the margins used', () => {
    const box = contentBox({ trim: sixByNine, pageCount: 120, pageNumber: 3, bleed: false });
    expect(box.margins).toEqual({ top: 0.5, bottom: 0.5, outside: 0.5, inside: 0.5 });
    expect(box.x).toBeCloseTo(36, 9);
  });

  it('throws on a page number outside the book', () => {
    expect(() => contentBox({ trim: sixByNine, pageCount: 24, pageNumber: 0, bleed: false })).toThrow(
      'Page number must be a whole number from 1 to 24, got 0.',
    );
    expect(() => contentBox({ trim: sixByNine, pageCount: 24, pageNumber: 25, bleed: false })).toThrow(
      /from 1 to 24, got 25/,
    );
  });

  it("meets or exceeds KDP's minimums for every trim, band, bleed and profile", () => {
    const pageCounts = GUTTER_BANDS.bands.flatMap((b) => [b.minPages, b.maxPages]);
    for (const trim of PAPERBACK_TRIMS.trims) {
      for (const pageCount of pageCounts) {
        for (const bleed of [false, true]) {
          for (const profile of ['minimum', 'recommended'] as const) {
            const gutter = gutterFor(pageCount);
            const edge = outsideMarginFor({ bleed });
            const page = interiorPageSize(trim, { bleed });
            for (const pageNumber of [1, 2]) {
              const box = contentBox({ trim, pageCount, pageNumber, bleed, profile });
              const left = ptToIn(box.x);
              const right = page.width - ptToIn(box.x + box.width);
              const bottom = ptToIn(box.y);
              const top = page.height - ptToIn(box.y + box.height);
              const [inside, outside] = pageNumber % 2 === 1 ? [left, right] : [right, left];
              const label = `${trim.id} ${pageCount}p bleed=${bleed} ${profile} p${pageNumber}`;
              expect(inside, label).toBeGreaterThanOrEqual(gutter - EPS);
              expect(outside, label).toBeGreaterThanOrEqual(edge - EPS);
              expect(top, label).toBeGreaterThanOrEqual(edge - EPS);
              expect(bottom, label).toBeGreaterThanOrEqual(edge - EPS);
              expect(box.width, label).toBeGreaterThan(0);
              expect(box.height, label).toBeGreaterThan(0);
            }
          }
        }
      }
    }
  });
});

describe('gutterBand() and nextGutterBand()', () => {
  it.each([
    [24, 24, 150],
    [150, 24, 150],
    [151, 151, 300],
    [300, 151, 300],
    [301, 301, 500],
    [828, 701, 828],
  ])('%i pages is in the %i–%i band', (pages, minPages, maxPages) => {
    expect(gutterBand(pages)).toMatchObject({ minPages, maxPages, gutter: gutterFor(pages) });
  });

  it.each([
    [24, 151, 0.5],
    [150, 151, 0.5],
    [151, 301, 0.625],
    [300, 301, 0.625],
    [500, 501, 0.75],
    [700, 701, 0.875],
  ])('after %i pages the gutter next grows at %i pages, to %f"', (pages, minPages, gutter) => {
    expect(nextGutterBand(pages)).toMatchObject({ minPages, gutter });
  });

  it('has no next band in the last one', () => {
    expect(nextGutterBand(701)).toBeNull();
    expect(nextGutterBand(828)).toBeNull();
  });

  it('throws outside the bands, like gutterFor()', () => {
    expect(() => gutterBand(23)).toThrow(/No KDP gutter for 23\u00A0pages/);
    expect(() => nextGutterBand(829)).toThrow(/No KDP gutter for 829\u00A0pages/);
  });
});
