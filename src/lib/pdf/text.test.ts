import { beforeAll, describe, expect, it } from 'vitest';
import { createDocument, fitTextInBox, measureText, wrapText, type PdfFont } from '@lib/pdf';
import { loadFontBytes } from './__tests__/harness';

let font: PdfFont;
beforeAll(async () => {
  const doc = await createDocument({ title: 'T', author: 'A', fonts: loadFontBytes(['geist-regular']) });
  font = doc.font('geist-regular');
});

describe('measureText', () => {
  it('is the advance width at the size, linear in the size', () => {
    const w10 = measureText(font, 'Word search', 10);
    expect(w10).toBeGreaterThan(40);
    expect(measureText(font, 'Word search', 20)).toBeCloseTo(w10 * 2, 9);
    expect(measureText(font, '', 10)).toBe(0);
  });
});

describe('fitTextInBox', () => {
  it('keeps the size when the text fits', () => {
    expect(fitTextInBox(font, 'Animals', { width: 300, size: 18, minSize: 10 })).toEqual({ ok: true, size: 18 });
  });

  it('shrinks until the text fits the width', () => {
    const fit = fitTextInBox(font, 'A rather long puzzle title', { width: 120, size: 18, minSize: 8 });
    expect(fit.ok).toBe(true);
    if (!fit.ok) return;
    expect(fit.size).toBeLessThan(18);
    expect(measureText(font, 'A rather long puzzle title', fit.size)).toBeLessThanOrEqual(120);
    expect(measureText(font, 'A rather long puzzle title', fit.size + 0.1)).toBeGreaterThan(120);
  });

  it('shrinks until the line fits the height', () => {
    const fit = fitTextInBox(font, 'Hi', { width: 300, height: 12, size: 18, minSize: 7 });
    expect(fit.ok && fit.size < 18 && (font.ascent - font.descent) * fit.size <= 12).toBe(true);
  });

  it('returns an error instead of going under the minimum', () => {
    const fit = fitTextInBox(font, 'A rather long puzzle title', { width: 60, size: 18, minSize: 12 });
    expect(fit).toEqual({ ok: false, error: expect.stringMatching(/12\u00A0pt/) });
  });

  it('never goes under 7 pt, whatever minimum it is given', () => {
    const fit = fitTextInBox(font, 'A rather long puzzle title', { width: 60, size: 18, minSize: 3 });
    expect(fit).toEqual({ ok: false, error: expect.stringMatching(/7\u00A0pt/) });
  });
});

describe('wrapText', () => {
  const text = 'Find every word in the list. Words read across, down and diagonally, forwards or backwards.';

  it('breaks at spaces into lines no wider than the width, keeping every word in order', () => {
    const wrapped = wrapText(font, text, { size: 10, width: 150 });
    expect(wrapped.ok).toBe(true);
    if (!wrapped.ok) return;
    expect(wrapped.lines.length).toBeGreaterThan(2);
    for (const line of wrapped.lines) expect(measureText(font, line, 10)).toBeLessThanOrEqual(150);
    expect(wrapped.lines.join(' ')).toBe(text);
  });

  it('puts as many words on a line as fit', () => {
    const wrapped = wrapText(font, text, { size: 10, width: 150 });
    if (!wrapped.ok) throw new Error(wrapped.error);
    const { lines } = wrapped;
    for (let i = 0; i < lines.length - 1; i++) {
      const nextWord = lines[i + 1]!.split(' ')[0];
      expect(measureText(font, `${lines[i]} ${nextWord}`, 10)).toBeGreaterThan(150);
    }
  });

  it('returns an error for a word wider than the line', () => {
    expect(wrapText(font, 'Supercalifragilistic', { size: 10, width: 40 })).toEqual({
      ok: false,
      error: expect.stringMatching(/Supercalifragilistic/),
    });
  });

  it('gives no lines for empty text', () => {
    expect(wrapText(font, '  ', { size: 10, width: 100 })).toEqual({ ok: true, lines: [] });
  });
});
