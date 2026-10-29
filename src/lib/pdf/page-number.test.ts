import { describe, expect, it } from 'vitest';
import { fontMetrics } from './fonts';
import { LARGE_PRINT_MIN_FONT_PT } from './guards';
import { layoutPageNumber, PAGE_NUMBER_STYLES, pageBody, pageNumberBand } from './page-number';
import { measureText } from './text';

const box = { x: 54, y: 54, width: 324, height: 540 };

describe('page numbers', () => {
  it('keep a footer band inside the content box: the body is the box less the band', () => {
    for (const largePrint of [false, true]) {
      const band = pageNumberBand(largePrint);
      const style = largePrint ? PAGE_NUMBER_STYLES.largePrint : PAGE_NUMBER_STYLES.standard;
      expect(band).toBe(style.size + style.gap);
      expect(pageBody(box, largePrint)).toEqual({ x: box.x, y: box.y + band, width: box.width, height: box.height - band });
    }
  });

  it('sit in the band, on the outside edge: right on right-hand pages, left on left-hand pages', () => {
    const right = layoutPageNumber(box, 37, { side: 'right', position: 'outside', largePrint: false });
    const width = measureText(fontMetrics(right.font), '37', right.size);
    expect(right).toMatchObject({ text: '37', font: 'geist-regular', size: PAGE_NUMBER_STYLES.standard.size });
    expect(right.x + width).toBeCloseTo(box.x + box.width, 6);
    const left = layoutPageNumber(box, 38, { side: 'left', position: 'outside', largePrint: false });
    expect(left.x).toBe(box.x);
    // Inside the band: descenders stay above the box's foot, digits below the body.
    for (const n of [right, left]) {
      const m = fontMetrics(n.font);
      expect(n.baseline + m.descent * n.size).toBeGreaterThanOrEqual(box.y - 1e-9);
      expect(n.baseline + m.ascent * n.size).toBeLessThanOrEqual(pageBody(box, false).y + 1e-9);
    }
  });

  it('can be centred, and use large print at our standard size', () => {
    const n = layoutPageNumber(box, 120, { side: 'left', position: 'centre', largePrint: true });
    const width = measureText(fontMetrics(n.font), '120', n.size);
    expect(n.x + width / 2).toBeCloseTo(box.x + box.width / 2, 6);
    expect(n.font).toBe('atkinson-regular');
    expect(n.size).toBeGreaterThanOrEqual(LARGE_PRINT_MIN_FONT_PT);
  });
});
