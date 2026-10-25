import { describe, expect, it } from 'vitest';
import { site } from '@config/site';

describe('site config (smoke test)', () => {
  it('resolves path aliases and keeps ads disabled by default', () => {
    expect(site.adsensePublisherId).toBeNull();
    expect(site.url).not.toMatch(/\/$/);
  });
});
