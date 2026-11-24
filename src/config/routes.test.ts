import { describe, expect, it } from 'vitest';
import { companyNav, legalNav, mainNav, puzzleMakers } from '@config/nav';
import { routePath } from '@config/routes';

describe('routePath', () => {
  it('maps build and dev pathnames to the public URL', () => {
    expect(routePath('/index.html')).toBe('/');
    expect(routePath('/')).toBe('/');
    expect(routePath('/word-search-maker.html')).toBe('/word-search-maker');
    expect(routePath('/word-search-maker')).toBe('/word-search-maker');
    expect(routePath('/kdp-calculators/spine.html')).toBe('/kdp-calculators/spine');
    expect(routePath('/guides/index.html')).toBe('/guides');
    expect(routePath('/404.html')).toBe('/404');
  });
});

describe('nav links', () => {
  it('follow the no-trailing-slash policy', () => {
    for (const link of [...puzzleMakers, ...mainNav, ...companyNav, ...legalNav]) {
      expect(link.href).toMatch(/^\/[a-z0-9-]+(\/[a-z0-9-]+)*$/);
    }
  });
});
