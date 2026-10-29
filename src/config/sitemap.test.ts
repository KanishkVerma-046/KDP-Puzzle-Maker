import { describe, expect, it } from 'vitest';
import { bookBuilder } from './nav';
import { countGuides, GUIDES_INDEX_MIN_GUIDES, guidesIndexIndexable, sitemapFilter } from './sitemap';

const page = (path: string) => `https://example.com${path}`;

describe('guides index policy', () => {
  it(`is indexable from ${GUIDES_INDEX_MIN_GUIDES} guides`, () => {
    expect(guidesIndexIndexable(GUIDES_INDEX_MIN_GUIDES - 1)).toBe(false);
    expect(guidesIndexIndexable(GUIDES_INDEX_MIN_GUIDES)).toBe(true);
  });

  it('counts the guide files', () => {
    expect(countGuides()).toBeGreaterThanOrEqual(1);
  });
});

describe('sitemapFilter', () => {
  it('leaves out the style guide always and /guides while it is noindex', () => {
    const few = sitemapFilter(1);
    expect(few(page('/styleguide'))).toBe(false);
    expect(few(page('/guides'))).toBe(false);
    expect(few(page('/kdp-trim-sizes'))).toBe(true);
    expect(few(page('/kdp-calculators'))).toBe(true);
    const enough = sitemapFilter(GUIDES_INDEX_MIN_GUIDES);
    expect(enough(page('/guides'))).toBe(true);
    expect(enough(page('/styleguide'))).toBe(false);
  });

  it('leaves out a page whose route is still planned', () => {
    expect(sitemapFilter(GUIDES_INDEX_MIN_GUIDES)(page(bookBuilder.href))).toBe(bookBuilder.status === 'live');
  });
});
