import { describe, expect, it } from 'vitest';
import { formatLength, inToMm, inToPt, mmToIn, ptToIn } from './units';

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
    expect(formatLength(0.27024)).toBe('0.27 in');
    expect(formatLength(12.52024)).toBe('12.52 in');
    expect(formatLength(0.375)).toBe('0.375 in');
    expect(formatLength(9.25)).toBe('9.25 in');
  });

  it('formats millimetres and points from an inch value', () => {
    expect(formatLength(0.125, { unit: 'mm' })).toBe('3.18 mm');
    expect(formatLength(0.5, { unit: 'pt' })).toBe('36 pt');
  });

  it('takes an explicit number of decimals', () => {
    expect(formatLength(0.27024, { decimals: 4 })).toBe('0.2702 in');
    expect(formatLength(0.27024, { decimals: 0 })).toBe('0 in');
  });

  it('rounds halves up without binary drift', () => {
    expect(formatLength(1.0005)).toBe('1.001 in');
    expect(formatLength(0.0625, { decimals: 3 })).toBe('0.063 in');
  });
});
