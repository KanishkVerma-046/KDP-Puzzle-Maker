import { describe, expect, it } from 'vitest';
import type { InteriorSpec } from './validate';
import { validateInterior } from './validate';
import { getTrim } from './trims';

const valid: InteriorSpec = {
  trim: getTrim('6x9'),
  pageCount: 120,
  paper: 'black-white',
  bleed: false,
  pageSize: { width: 6, height: 9 },
  margins: { top: 0.5, bottom: 0.5, outside: 0.5, inside: 0.5 },
  minFontSize: 9,
  minLineWidth: 1,
};

function codes(spec: Partial<InteriorSpec>): string[] {
  return validateInterior({ ...valid, ...spec }).issues.map((i) => i.code);
}

describe('validateInterior()', () => {
  it('passes a valid spec', () => {
    expect(validateInterior(valid)).toEqual({ ok: true, issues: [] });
  });

  it("passes KDP's exact minimums (no bleed and bleed)", () => {
    expect(
      codes({ margins: { top: 0.25, bottom: 0.25, outside: 0.25, inside: 0.375 }, minFontSize: 7, minLineWidth: 0.75 }),
    ).toEqual([]);
    expect(
      codes({
        bleed: true,
        pageSize: { width: 6.125, height: 9.25 },
        margins: { top: 0.375, bottom: 0.375, outside: 0.375, inside: 0.375 },
      }),
    ).toEqual([]);
  });

  it('leaves out the font and line checks when no sizes are given', () => {
    expect(codes({ minFontSize: undefined, minLineWidth: undefined })).toEqual([]);
  });

  it.each<[string, Partial<InteriorSpec>]>([
    ['page-count-odd', { pageCount: 121 }],
    ['page-count-too-low', { pageCount: 22 }],
    [
      'page-count-too-high',
      {
        trim: getTrim('8.5x11'),
        pageSize: { width: 8.5, height: 11 },
        pageCount: 600,
        margins: { ...valid.margins, inside: 0.75 },
      },
    ],
    ['ink-paper-unavailable', { trim: getTrim('8.27x11.69'), pageSize: { width: 8.27, height: 11.69 }, paper: 'standard-color' }],
    ['page-size-mismatch', { pageSize: { width: 6.125, height: 9.25 } }],
    ['gutter-too-small', { pageCount: 160, margins: { ...valid.margins, inside: 0.45 } }],
    ['outside-margin-too-small', { margins: { ...valid.margins, outside: 0.2 } }],
    ['top-margin-too-small', { margins: { ...valid.margins, top: 0.2 } }],
    ['bottom-margin-too-small', { bleed: true, pageSize: { width: 6.125, height: 9.25 }, margins: { ...valid.margins, bottom: 0.3 } }],
    ['font-too-small', { minFontSize: 6.5 }],
    ['line-too-thin', { minLineWidth: 0.5 }],
  ])('reports %s on its own', (code, spec) => {
    const result = validateInterior({ ...valid, ...spec });
    expect(result.ok).toBe(false);
    expect(result.issues.map((i) => i.code)).toEqual([code]);
    const [issue] = result.issues;
    expect(issue.message.length).toBeGreaterThan(20);
    expect(issue.rule.length).toBeGreaterThan(10);
    expect(issue.sourceUrl).toMatch(/^https:\/\/kdp\.amazon\.com\//);
  });

  it('explains the problem with the numbers involved', () => {
    const [issue] = validateInterior({ ...valid, pageCount: 160, margins: { ...valid.margins, inside: 0.45 } }).issues;
    expect(issue.message).toBe('The inside margin (gutter) is 0.45\u00A0in; a 160-page book needs at least 0.5\u00A0in.');
    expect(issue.rule).toBe('Inside margin by page count: 24–150\u00A0pages 0.375\u00A0in, 151–300\u00A0pages 0.5\u00A0in, 301–500\u00A0pages 0.625\u00A0in, 501–700\u00A0pages 0.75\u00A0in, 701–828\u00A0pages 0.875\u00A0in.');
  });

  it('rounds sizes in messages', () => {
    const a4 = getTrim('8.27x11.69');
    const [issue] = validateInterior({ ...valid, trim: a4, bleed: true, pageSize: { width: 8.27, height: 11.69 } }).issues;
    expect(issue.message).toBe(
      'The page size is 8.27\u00A0× 11.69\u00A0in; 8.27\u00A0× 11.69\u00A0in with bleed needs 8.395\u00A0× 11.94\u00A0in.',
    );
  });

  it('reports several issues at once', () => {
    expect(codes({ pageCount: 121, minFontSize: 5, margins: { ...valid.margins, top: 0.1 } })).toEqual([
      'page-count-odd',
      'top-margin-too-small',
      'font-too-small',
    ]);
  });

  it('tolerates rounding in the page size but not real mismatches', () => {
    expect(codes({ pageSize: { width: 6.0005, height: 8.9995 } })).toEqual([]);
    expect(codes({ pageSize: { width: 6.01, height: 9 } })).toEqual(['page-size-mismatch']);
  });
});
