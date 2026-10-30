import { describe, expect, it } from 'vitest';
import { pageNoindex, robotsTxt } from './indexing';

const origin = 'https://example.com';

describe('before launch (indexable false)', () => {
  it('puts noindex on every page', () => {
    expect(pageNoindex({ indexable: false, page: false })).toBe(true);
    expect(pageNoindex({ indexable: false, page: true })).toBe(true);
  });

  it('allows crawling (so the noindex is seen) and lists no sitemap', () => {
    const robots = robotsTxt({ indexable: false, origin });
    expect(robots).toBe('User-agent: *\nAllow: /\n');
    expect(robots).not.toMatch(/Disallow|Sitemap/);
  });
});

describe('after launch (indexable true)', () => {
  it('drops the site-wide noindex and keeps the per-page exceptions', () => {
    expect(pageNoindex({ indexable: true, page: false })).toBe(false);
    // The style guide, 404 and a thin /guides pass `noindex` themselves.
    expect(pageNoindex({ indexable: true, page: true })).toBe(true);
  });

  it('points robots.txt to the sitemap and still allows everything', () => {
    const robots = robotsTxt({ indexable: true, origin });
    expect(robots).toBe('User-agent: *\nAllow: /\n\nSitemap: https://example.com/sitemap-index.xml\n');
    expect(robots).not.toMatch(/Disallow/);
  });
});
