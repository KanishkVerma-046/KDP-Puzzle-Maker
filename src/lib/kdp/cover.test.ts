import { describe, expect, it } from 'vitest';
import { coverSize, spineTextAllowed, spineWidth } from './cover';
import { getTrim } from './trims';

const P = 10; // toBeCloseTo precision (decimal places)

describe('spineWidth()', () => {
  it('multiplies the page count by the per-page factor (worked by hand)', () => {
    expect(spineWidth(120, 'black-white')).toBeCloseTo(0.27024, P); // 120 × 0.002252
    expect(spineWidth(100, 'black-cream')).toBeCloseTo(0.25, P); // 100 × 0.0025
    expect(spineWidth(200, 'black-groundwood')).toBeCloseTo(0.47, P); // 200 × 0.00235
    expect(spineWidth(100, 'standard-color')).toBeCloseTo(0.2252, P); // 100 × 0.002252
    expect(spineWidth(100, 'premium-color')).toBeCloseTo(0.2347, P); // 100 × 0.002347
  });

  it('throws on a page count that is not a positive whole number', () => {
    expect(() => spineWidth(0, 'black-white')).toThrow(/positive whole number/);
    expect(() => spineWidth(10.5, 'black-white')).toThrow(/positive whole number/);
  });
});

describe('spineTextAllowed()', () => {
  it.each([
    [78, false],
    [79, true],
    [80, true],
  ])('%i pages → allowed: %s', (pages, allowed) => {
    const result = spineTextAllowed(pages);
    expect(result.allowed).toBe(allowed);
    expect(result.minPages).toBe(79);
    expect(result.note).toMatch(/Cover Creator/);
    expect(result.note).toMatch(/80/);
  });
});

describe('coverSize()', () => {
  it('6 × 9, 120 pages, white → 12.52024" × 9.25"', () => {
    const c = coverSize({ trim: getTrim('6x9'), pageCount: 120, paper: 'black-white' });
    expect(c.pageCount).toBe(120);
    expect(c.width).toBeCloseTo(12.52024, P); // 0.125 + 6 + 0.27024 + 6 + 0.125
    expect(c.height).toBeCloseTo(9.25, P); // 0.125 + 9 + 0.125
    expect(c.bleed).toBe(0.125);
    expect(c.spineWidth).toBeCloseTo(0.27024, P);
    expect(c.back.x).toBeCloseTo(0.125, P);
    expect(c.back.width).toBe(6);
    expect(c.spine.x).toBeCloseTo(6.125, P);
    expect(c.spine.width).toBeCloseTo(0.27024, P);
    expect(c.front.x).toBeCloseTo(6.39524, P);
    expect(c.front.width).toBe(6);
    expect(c.front.x + c.front.width + c.bleed).toBeCloseTo(c.width, P);
  });

  it('8.5 × 11, 100 pages, cream → 17.5" × 11.25"', () => {
    const c = coverSize({ trim: getTrim('8.5x11'), pageCount: 100, paper: 'black-cream' });
    expect(c.width).toBeCloseTo(17.5, P); // 0.125 + 8.5 + 0.25 + 8.5 + 0.125
    expect(c.height).toBeCloseTo(11.25, P);
    expect(c.spineWidth).toBeCloseTo(0.25, P);
    expect(c.back.x).toBeCloseTo(0.125, P);
    expect(c.spine.x).toBeCloseTo(8.625, P);
    expect(c.front.x).toBeCloseTo(8.875, P);
  });

  it('places safe zones 0.125" inside each panel and 0.0625" inside the spine', () => {
    const c = coverSize({ trim: getTrim('6x9'), pageCount: 120, paper: 'black-white' });
    expect(c.safeZones.back.x).toBeCloseTo(0.25, P);
    expect(c.safeZones.back.y).toBeCloseTo(0.25, P);
    expect(c.safeZones.back.width).toBeCloseTo(5.75, P);
    expect(c.safeZones.back.height).toBeCloseTo(8.75, P);
    expect(c.safeZones.front.x).toBeCloseTo(6.52024, P);
    expect(c.safeZones.front.width).toBeCloseTo(5.75, P);
    expect(c.safeZones.spine).not.toBeNull();
    expect(c.safeZones.spine!.x).toBeCloseTo(6.1875, P);
    expect(c.safeZones.spine!.width).toBeCloseTo(0.27024 - 0.125, P);
    expect(c.safeZones.spine!.y).toBeCloseTo(0.25, P);
    expect(c.safeZones.spine!.height).toBeCloseTo(8.75, P);
    expect(c.spineText).toMatchObject({ allowed: true, minPages: 79, clearance: 0.0625 });
    expect(c.foldVariance).toBe(0.0625);
  });

  it('has no spine safe zone and disallows spine text on a thin book', () => {
    const c = coverSize({ trim: getTrim('6x9'), pageCount: 24, paper: 'black-white' });
    expect(c.spineText.allowed).toBe(false);
    expect(c.safeZones.spine).toBeNull();
  });

  it('normalizes the page count first (odd rounds up, limits enforced)', () => {
    const c = coverSize({ trim: getTrim('6x9'), pageCount: 119, paper: 'black-white' });
    expect(c.pageCount).toBe(120);
    expect(c.spineWidth).toBeCloseTo(0.27024, P);
    expect(() => coverSize({ trim: getTrim('8.5x11'), pageCount: 600, paper: 'black-white' })).toThrow(
      /above the maximum of 590/,
    );
  });

  it('carries the barcode box size and corner, without a position KDP does not publish', () => {
    const c = coverSize({ trim: getTrim('6x9'), pageCount: 120, paper: 'black-white' });
    expect(c.barcode).toEqual({ width: 2, height: 1.2, panel: 'back', corner: 'bottom-right' });
  });
});
