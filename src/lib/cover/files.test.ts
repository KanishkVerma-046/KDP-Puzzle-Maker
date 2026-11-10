import { describe, expect, it } from 'vitest';
import { getTrim } from '@lib/kdp';
import { templateFileName, TEMPLATE_FORMATS } from './files';
import { templateSvg } from './svg';
import { coverTemplate, GUIDE_NOTE } from './template';

describe('templateFileName()', () => {
  it('names the trim, pages and paper', () => {
    const book = { trim: '6x9', pageCount: 120, paper: 'black-white' as const };
    expect(TEMPLATE_FORMATS.map((f) => templateFileName(f, book))).toEqual([
      'kdp-cover-template-6x9-120-pages-white.pdf',
      'kdp-cover-template-6x9-120-pages-white.png',
      'kdp-cover-template-6x9-120-pages-white-transparent.png',
      'kdp-cover-template-6x9-120-pages-white.svg',
    ]);
    expect(templateFileName('pdf', { trim: '8.27x11.69', pageCount: 730, paper: 'black-cream' })).toBe('kdp-cover-template-8.27x11.69-730-pages-cream.pdf');
    expect(templateFileName('png-white', { trim: '8x10', pageCount: 100, paper: 'premium-color' })).toBe('kdp-cover-template-8x10-100-pages-premium-color.png');
  });
});

describe('templateSvg()', () => {
  const template = coverTemplate({ trim: getTrim('6x9'), pageCount: 120, paper: 'black-white' });

  it('is the full cover size in inches, with a points viewBox', () => {
    const svg = templateSvg(template, { background: 'transparent' });
    expect(svg).toContain(`width="${template.width}in" height="9.25in"`);
    expect(svg).toContain(`viewBox="0 0 ${Math.round(template.width * 72 * 1000) / 1000} 666"`);
    expect(svg).toContain('Guide only: hide or delete this layer');
    expect(svg).not.toContain(' ');
    expect(svg).not.toMatch(/<rect width="[\d.]+" height="[\d.]+" fill="#ffffff"/);
    expect(templateSvg(template, { background: 'white' })).toMatch(/<rect width="[\d.]+" height="666" fill="#ffffff"\/>/);
    expect(GUIDE_NOTE).toMatch(/^Guide only/);
  });

  it('draws each area in its own colour', () => {
    const svg = templateSvg(template, { background: 'transparent' });
    for (const hex of ['#e5484d', '#0b6bde', '#8e4ec6', '#1d9a54', '#e09a00']) expect(svg).toContain(hex);
    expect(svg).toContain('transform="rotate(90 ');
  });
});
