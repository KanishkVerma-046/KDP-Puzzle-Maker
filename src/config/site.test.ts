import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { featureCondition, isPlaceholder, PAGES_DEV_URL, site, siteFeatures, sitePlaceholders } from '@config/site';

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

  it('include the domain, and the site moves to it before it is indexable', () => {
    // A launch on the pages.dev address would index the wrong host.
    if (isPlaceholder(site.domain)) {
      expect(sitePlaceholders()).toContain('domain');
      expect(site.url).toBe(PAGES_DEV_URL);
    } else {
      expect(site.domain).toMatch(/^[a-z0-9.-]+\.[a-z]{2,}$/);
      // The bare domain is the one address; www.<domain> only redirects to it (docs/launch.md).
      expect(site.domain).not.toMatch(/^www\./);
      expect(site.url).toBe(`https://${site.domain}`);
    }
    if (site.indexable) expect(site.url).not.toBe(PAGES_DEV_URL);
    expect(site.author.url).toBe(site.url);
  });

  it('recognises a placeholder', () => {
    expect(isPlaceholder('[YOUR NAME]')).toBe(true);
    expect(isPlaceholder('Jo Bloggs')).toBe(false);
    expect(isPlaceholder('hello@example.com')).toBe(false);
  });
});

describe('launch settings', () => {
  it('derive the features the legal pages and the CSP follow', () => {
    expect(siteFeatures.analytics).toBe(site.cloudflareAnalyticsToken !== null);
    expect(siteFeatures.ads).toBe(site.adsensePublisherId !== null);
    expect(featureCondition('analytics')).toBe(siteFeatures.analytics);
    expect(featureCondition('no-analytics')).toBe(!siteFeatures.analytics);
    expect(featureCondition('ads')).toBe(siteFeatures.ads);
    expect(featureCondition('no-ads')).toBe(!siteFeatures.ads);
  });

  it('take bare values, not markup', () => {
    if (site.cloudflareAnalyticsToken !== null) expect(site.cloudflareAnalyticsToken).toMatch(/^[0-9a-f]{32}$/);
    if (site.searchConsoleVerification !== null) expect(site.searchConsoleVerification).toMatch(/^[\w-]+$/);
    if (site.adsensePublisherId !== null) expect(site.adsensePublisherId).toMatch(/^ca-pub-\d{16}$/);
  });
});

describe('legal pages', () => {
  const dir = join(process.cwd(), 'src/content/info');
  const pages = readdirSync(dir).map((name) => ({ name, text: readFileSync(join(dir, name), 'utf8') }));

  it('are rewritten for ads before ads go live', () => {
    // The ads branches of /privacy and /cookies are drafts until the owner names the consent tool.
    const pending = pages.filter((page) => page.text.includes('TODO(owner, AdSense)')).map((page) => page.name);
    if (siteFeatures.ads) expect(pending).toEqual([]);
    else expect(pending).toEqual(['cookies.mdx', 'privacy.mdx']);
  });

  it('describe analytics from the setting, not by hand', () => {
    for (const name of ['cookies.mdx', 'privacy.mdx']) {
      const text = pages.find((page) => page.name === name)!.text;
      expect(text).toContain('<SiteFeature when="analytics">');
      expect(text).toContain('<SiteFeature when="no-analytics">');
    }
  });
});
