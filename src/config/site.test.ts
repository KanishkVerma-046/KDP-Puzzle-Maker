import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { feedbackFormLink, featureCondition, isPlaceholder, PAGES_DEV_URL, site, siteFeatures, sitePlaceholders } from '@config/site';
import { INDEXNOW_KEY } from '@config/well-known';

describe('site config (smoke test)', () => {
  it('resolves path aliases and keeps ads disabled by default', () => {
    expect(site.adsensePublisherId).toBeNull();
    expect(site.url).not.toMatch(/\/$/);
  });
});

describe('owner details', () => {
  it('that the pages show are set before the site is indexable', () => {
    // The contact email shows on the Contact and legal pages and in security.txt, and the
    // domain is the canonical address. The owner's name is only the engines package's LICENSE
    // copyright line (never on the site), so it may stay a placeholder at launch (owner,
    // 2026-11-24); it must be set before that package is published.
    expect(sitePlaceholders().every((name) => ['owner.name', 'owner.email', 'domain'].includes(name))).toBe(true);
    if (site.indexable) expect(sitePlaceholders().filter((name) => name !== 'owner.name')).toEqual([]);
  });

  it('keep the owner’s name off the pages (only the LICENSE uses it)', () => {
    const dirs = ['src/content', 'src/pages', 'src/components', 'src/layouts'];
    const users = dirs.flatMap((dir) =>
      readdirSync(dir, { recursive: true, encoding: 'utf8' })
        .filter((name) => /\.(astro|mdx|tsx?)$/.test(name) && !/\.test\.tsx?$/.test(name))
        .filter((name) => readFileSync(join(dir, name), 'utf8').includes('owner.name'))
        .map((name) => join(dir, name)),
    );
    expect(users).toEqual([]);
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
    expect(siteFeatures.gtm).toBe(site.googleTagManagerId !== null);
    expect(siteFeatures.ads).toBe(site.adsensePublisherId !== null);
    expect(siteFeatures.form).toBe(site.feedbackFormUrl !== null);
    expect(featureCondition('analytics')).toBe(siteFeatures.analytics);
    expect(featureCondition('no-analytics')).toBe(!siteFeatures.analytics);
    expect(featureCondition('gtm')).toBe(siteFeatures.gtm);
    expect(featureCondition('no-gtm')).toBe(!siteFeatures.gtm);
    expect(featureCondition('ads')).toBe(siteFeatures.ads);
    expect(featureCondition('no-ads')).toBe(!siteFeatures.ads);
    expect(featureCondition('form')).toBe(siteFeatures.form);
    expect(featureCondition('no-form')).toBe(!siteFeatures.form);
  });

  it('take bare values, not markup', () => {
    if (site.cloudflareAnalyticsToken !== null) expect(site.cloudflareAnalyticsToken).toMatch(/^[0-9a-f]{32}$/);
    if (site.googleTagManagerId !== null) expect(site.googleTagManagerId).toMatch(/^GTM-[A-Z0-9]+$/);
    if (site.searchConsoleVerification !== null) expect(site.searchConsoleVerification).toMatch(/^[\w-]+$/);
    if (site.indexNowKey !== null) expect(site.indexNowKey).toMatch(INDEXNOW_KEY);
    if (site.adsensePublisherId !== null) expect(site.adsensePublisherId).toMatch(/^ca-pub-\d{16}$/);
    // The CSP frames docs.google.com only, so the form must be a Google Form's embed address.
    if (site.feedbackFormUrl !== null) {
      expect(site.feedbackFormUrl).toMatch(/^https:\/\/docs\.google\.com\/forms\/d\/e\/[\w-]+\/viewform\?/);
      expect(new URL(site.feedbackFormUrl).searchParams.get('embedded')).toBe('true');
    }
  });

  it('link the Google Form’s own page next to the embed', () => {
    expect(feedbackFormLink('https://docs.google.com/forms/d/e/1FAIpQLSabc/viewform?embedded=true')).toBe(
      'https://docs.google.com/forms/d/e/1FAIpQLSabc/viewform',
    );
    expect(feedbackFormLink('https://docs.google.com/forms/d/e/x/viewform?usp=pp_url&embedded=true')).toBe(
      'https://docs.google.com/forms/d/e/x/viewform?usp=pp_url',
    );
  });
});

describe('legal pages', () => {
  const dir = join(process.cwd(), 'src/content/info');
  const pages = readdirSync(dir).map((name) => ({ name, text: readFileSync(join(dir, name), 'utf8') }));
  const page = (name: string) => pages.find((p) => p.name === name)!.text;

  it('are rewritten for ads before ads go live', () => {
    // The ads branches of /privacy are drafts until the owner names the consent tool.
    const pending = pages.filter((p) => p.text.includes('TODO(owner, AdSense)')).map((p) => p.name);
    if (siteFeatures.ads) expect(pending).toEqual([]);
    else expect(pending).toEqual(['privacy.mdx']);
  });

  it('describe analytics, ads and the feedback form from the settings, not by hand', () => {
    for (const when of ['analytics', 'no-analytics', 'gtm', 'no-gtm', 'ads', 'no-ads', 'form']) {
      expect(page('privacy.mdx')).toContain(`<SiteFeature when="${when}">`);
    }
    expect(page('contact.mdx')).toContain('<FeedbackForm');
  });

  it('carry the house label: About, Contact, or Legal (which shows “Last updated”)', () => {
    const label = (text: string) => text.match(/^label: (\w+)$/m)?.[1];
    expect(Object.fromEntries(pages.map((p) => [p.name, label(p.text)]))).toEqual({
      'about.mdx': 'About',
      'contact.mdx': 'Contact',
      'disclaimer.mdx': 'Legal',
      'privacy.mdx': 'Legal',
      'terms.mdx': 'Legal',
    });
  });

  it('name no placeholder that no longer exists', () => {
    for (const p of pages) expect(p.text, p.name).not.toMatch(/\[(?:YOUR NAME|GOVERNING LAW)\]|governingLaw/);
  });
});
