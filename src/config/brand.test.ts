import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BRAND_COLORS, markParts } from './brand';

const css = readFileSync(join(process.cwd(), 'src/styles/global.css'), 'utf8');
// The light tokens come first (@theme); the dark ones are redefined later, in the same order.
const values = (token: string) => [...css.matchAll(new RegExp(`--color-${token}: (#[0-9a-f]{6});`, 'g'))].map((m) => m[1]);

describe('BRAND_COLORS', () => {
  it.each(Object.entries(BRAND_COLORS))('%s mirrors its global.css token', (token, { light, dark }) => {
    const [cssLight, cssDark] = values(token);
    expect(light).toBe(cssLight);
    expect(dark).toBe(cssDark);
  });
});

describe('markParts', () => {
  it('takes the drawing out of mark.svg, without its comment', () => {
    const source = readFileSync(join(process.cwd(), 'src/assets/brand/mark.svg'), 'utf8');
    const { viewBox, body } = markParts(source);
    expect(viewBox).toBe('0 0 32 32');
    expect(body).toMatch(/^<rect/);
    expect(body).not.toMatch(/<!--|<svg|<\/svg>/);
    expect(body).toContain('currentColor');
  });
});
