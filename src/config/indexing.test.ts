import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ALLOWED_AI_CRAWLERS,
  BLOCKED_AI_TRAINING_CRAWLERS,
  hiddenPaths,
  pageNoindex,
  robotsGroups,
  robotsTxt,
  SITEMAP_FILENAME_BASE,
  SITEMAP_FILE,
  SITEMAP_BUILT_INDEX,
  SITEMAP_BUILT_PAGES,
} from './indexing';
import { allNavLinks } from './nav';

const origin = 'https://example.com';

const BODY = `# Default: allow all crawlers; hide the error page only
User-agent: *
Allow: /
Disallow: /404

# Anthropic crawlers: allowed; hide the error page only
User-agent: ClaudeBot
Allow: /
Disallow: /404

User-agent: Claude-User
Allow: /
Disallow: /404

User-agent: Claude-SearchBot
Allow: /
Disallow: /404

# AI-training crawlers: blocked from all content
User-agent: Amazonbot
Disallow: /

User-agent: Applebot-Extended
Disallow: /

User-agent: Bytespider
Disallow: /

User-agent: CCBot
Disallow: /

User-agent: GPTBot
Disallow: /

User-agent: Google-Extended
Disallow: /

User-agent: meta-externalagent
Disallow: /
`;

/** Every page route: the nav's (live and planned) and the static page files, nested printables too. */
const pages = [
  ...new Set([
    ...allNavLinks.map((link) => link.href.split('#')[0]!),
    ...readdirSync('src/pages', { recursive: true })
      .map((name) => String(name).replace(/\\/g, '/'))
      .filter((name) => name.endsWith('.astro') && !name.includes('['))
      .map((name) => `/${name.replace(/\.astro$/, '')}`.replace(/^\/index$/, '/')),
  ]),
].filter((path) => path !== '/404');

describe('before launch (indexable false)', () => {
  it('puts noindex on every page', () => {
    expect(pageNoindex({ indexable: false, page: false })).toBe(true);
    expect(pageNoindex({ indexable: false, page: true })).toBe(true);
  });

});

describe('after launch (indexable true)', () => {
  it('drops the site-wide noindex and keeps the per-page exceptions', () => {
    expect(pageNoindex({ indexable: true, page: false })).toBe(false);
    // The style guide, 404 and a thin /guides pass `noindex` themselves.
    expect(pageNoindex({ indexable: true, page: true })).toBe(true);
  });

  it('publishes the page list as sitemap.xml, the only sitemap, in place of the files the integration writes', () => {
    expect(SITEMAP_FILE).toBe('sitemap.xml');
    expect(SITEMAP_BUILT_INDEX).toBe(`${SITEMAP_FILENAME_BASE}-index.xml`);
    expect(SITEMAP_BUILT_PAGES).toBe(`${SITEMAP_FILENAME_BASE}-0.xml`);
    // astro.config.mjs hands the same base to @astrojs/sitemap, and launchFiles (which moves
    // the list and deletes both originals) comes after it; check:seo confirms the built files.
    const config = readFileSync('astro.config.mjs', 'utf8');
    expect(config).toMatch(/sitemap\(\{ filenameBase: SITEMAP_FILENAME_BASE\b/);
    expect(config.indexOf('launchFiles()')).toBeGreaterThan(config.indexOf('sitemap({'));
  });
});

describe('robots.txt', () => {
  const robots = robotsTxt({ origin });

  it('is the same before and after launch, ending with the Sitemap line', () => {
    expect(robots).toBe(`${BODY}\nSitemap: https://example.com/sitemap.xml\n`);
  });

  it('hides no page from the crawlers we let in, /styleguide and /guides included', () => {
    expect(pages).toEqual(expect.arrayContaining(['/', '/styleguide', '/guides', '/word-search-maker', '/printable-sudoku']));
    expect(hiddenPaths(robots, pages)).toEqual([]);
    expect(hiddenPaths(robots, ['/404'])).toEqual(['/404']);
  });

  it('has one group per crawler: allowed ones hide only /404, training ones are blocked from everything', () => {
    const groups = robotsGroups(robots);
    expect(groups.map((group) => group.agents)).toEqual([['*'], ...ALLOWED_AI_CRAWLERS.map((a) => [a]), ...BLOCKED_AI_TRAINING_CRAWLERS.map((a) => [a])]);
    for (const group of groups) {
      const blocked = BLOCKED_AI_TRAINING_CRAWLERS.includes(group.agents[0]!);
      expect(group.rules).toEqual(blocked ? [{ allow: false, path: '/' }] : [{ allow: true, path: '/' }, { allow: false, path: '/404' }]);
    }
  });
});

describe('hiddenPaths', () => {
  it('lets the longest rule win and counts a Disallow from any non-training group', () => {
    const txt = 'User-agent: *\nAllow: /\nDisallow: /guides\n\nUser-agent: GPTBot\nDisallow: /\n';
    expect(hiddenPaths(txt, ['/', '/guides', '/guides/x', '/maze-generator'])).toEqual(['/guides', '/guides/x']);
    expect(hiddenPaths('User-agent: GPTBot\nUser-agent: Foo\nDisallow: /\n', ['/'])).toEqual(['/']);
    expect(hiddenPaths('User-agent: *\nDisallow:\n', ['/'])).toEqual([]);
  });
});
