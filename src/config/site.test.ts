import { describe, expect, it } from 'vitest';
import { isPlaceholder, site, sitePlaceholders } from '@config/site';

describe('site config (smoke test)', () => {
  it('resolves path aliases and keeps ads disabled by default', () => {
    expect(site.adsensePublisherId).toBeNull();
    expect(site.url).not.toMatch(/\/$/);
  });
});

describe('owner details', () => {
  it('are all set before the site is indexable', () => {
    // Placeholders ([YOUR NAME] and so on) show on the About, Contact, Privacy and Terms pages.
    if (site.indexable) expect(sitePlaceholders()).toEqual([]);
  });

  it('recognises a placeholder', () => {
    expect(isPlaceholder('[YOUR NAME]')).toBe(true);
    expect(isPlaceholder('Jo Bloggs')).toBe(false);
    expect(isPlaceholder('hello@example.com')).toBe(false);
  });
});
