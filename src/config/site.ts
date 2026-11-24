/**
 * Site-wide settings. If you run your own copy of this site, replace these
 * values (especially `adsensePublisherId`) with your own.
 */
export interface SiteConfig {
  /** Display name used in titles, header and footer. */
  name: string;
  /** One-line description: home page meta description and social cards. */
  description: string;
  /**
   * Canonical origin, no trailing slash: canonical URLs, the sitemap, robots.txt, Open Graph,
   * structured data and security.txt. Derived from `domain` (the pages.dev address until it is set).
   */
  url: string;
  /** Public source repository. */
  repoUrl: string;
  /**
   * Google AdSense publisher ID, e.g. "ca-pub-1234567890123456".
   * While null, every <AdSlot> renders nothing and no ad script loads.
   */
  adsensePublisherId: string | null;
  /**
   * While false, every page is noindex, so a pre-launch deploy stays out of search
   * results. Set true at launch.
   */
  indexable: boolean;
  /**
   * Cloudflare Web Analytics site token (docs/launch.md says where to find it). While null no
   * analytics script loads and /privacy says there are none; set, production builds load the
   * beacon, the CSP allows it and /privacy describes it.
   */
  cloudflareAnalyticsToken: string | null;
  /**
   * Google Tag Manager container ID ("GTM-XXXXXXX"), or null. Set, production builds load the
   * container with Google Consent Mode defaults (src/config/gtm.ts), the CSP allows Google Tag
   * Manager and Google Analytics, and /privacy describes them.
   */
  googleTagManagerId: string | null;
  /** The Google Search Console HTML-tag value (the `content` of google-site-verification), or null. */
  searchConsoleVerification: string | null;
  /**
   * IndexNow key (Bing and other IndexNow search engines), or null. Set, the build writes
   * `/<key>.txt` holding it, and `npm run indexnow` submits every sitemap URL after a deploy.
   */
  indexNowKey: string | null;
  /** Byline for guides (Article JSON-LD). */
  author: { type: 'Organization' | 'Person'; name: string; url: string };
  /**
   * Who runs the site. `name` is the copyright holder in src/lib/puzzles/LICENSE (a test keeps
   * the two in step; no page shows it). `email` is the contact address on the Contact and legal
   * pages and in security.txt. A value in [square brackets] is a placeholder (`isPlaceholder`):
   * pages show it as it is, and a test fails while the site is indexable with one left.
   */
  owner: { name: string; email: string };
  /** The custom domain without https://, e.g. "example.com". `url` follows it once it is set. */
  domain: string;
  /**
   * The Google Form for ratings, bugs and ideas: its embed address (Send, the <> tab, the
   * iframe's `src`, ending `viewform?embedded=true`), or null. Set, /contact embeds it, the
   * CSP allows frames from docs.google.com, and /privacy describes Google Forms.
   */
  feedbackFormUrl: string | null;
}

/** True for a value still in [square brackets]: an owner detail not decided yet. */
export const isPlaceholder = (value: string): boolean => /^\[[^\]]*\]$/.test(value);

/** The Cloudflare Pages address: the canonical origin until the custom domain is set. */
export const PAGES_DEV_URL = 'https://kdp-puzzle-maker.pages.dev';

// The custom domain, bare (docs/launch.md): the site's one address; www redirects to it.
// Everything that names the site's address follows it.
const domain = 'kdppuzzlemaker.com';
const url = isPlaceholder(domain) ? PAGES_DEV_URL : `https://${domain}`;

export const site: SiteConfig = {
  name: 'KDP Puzzle Maker',
  description:
    'Free, open-source puzzle book maker for Amazon KDP. Make print-ready word search, sudoku and maze interiors in your browser.',
  url,
  repoUrl: 'https://github.com/KanishkVerma-046/KDP-Puzzle-Maker',
  adsensePublisherId: null,
  // The launch switch: true only on the owner's go-ahead (docs/launch.md).
  indexable: true,
  cloudflareAnalyticsToken: null,
  googleTagManagerId: 'GTM-W444Q76B',
  searchConsoleVerification: null,
  indexNowKey: 'f4c63a792a61463e95f24d440bc9b689',
  author: { type: 'Organization', name: 'KDP Puzzle Maker', url },
  // TODO(owner): your GitHub name (the LICENSE copyright line). The contact address goes
  // through Cloudflare Email Routing (docs/launch.md).
  owner: { name: '[YOUR NAME]', email: 'hello@kdppuzzlemaker.com' },
  domain,
  // The Google Form's embed address (docs/launch.md).
  feedbackFormUrl: 'https://docs.google.com/forms/d/e/1FAIpQLSfSTZTWqgEibXn__bdQafpzHER4vNjLqptijTDBvMipc2A58A/viewform?embedded=true',
};

/** What the site runs, from the values above: the legal pages and the CSP follow these. */
export const siteFeatures = {
  analytics: site.cloudflareAnalyticsToken !== null,
  gtm: site.googleTagManagerId !== null,
  ads: site.adsensePublisherId !== null,
  form: site.feedbackFormUrl !== null,
} as const;

/** A condition on a site feature: legal copy shown only while it is on (`ads`) or off (`no-ads`). */
export type FeatureCondition = 'analytics' | 'no-analytics' | 'gtm' | 'no-gtm' | 'ads' | 'no-ads' | 'form' | 'no-form';
export const FEATURE_CONDITIONS = [
  'analytics',
  'no-analytics',
  'gtm',
  'no-gtm',
  'ads',
  'no-ads',
  'form',
  'no-form',
] as const satisfies readonly FeatureCondition[];

export const featureCondition = (when: FeatureCondition): boolean =>
  when.startsWith('no-') ? !siteFeatures[when.slice(3) as keyof typeof siteFeatures] : siteFeatures[when as keyof typeof siteFeatures];

/** The Google Form's own page (the embed address without `embedded=true`), for a plain link. */
export const feedbackFormLink = (embedUrl: string): string => {
  const url = new URL(embedUrl);
  url.searchParams.delete('embedded');
  return url.href;
};

/** Every owner detail still a placeholder, by name. */
export const sitePlaceholders = (): string[] =>
  Object.entries({
    'owner.name': site.owner.name,
    'owner.email': site.owner.email,
    domain: site.domain,
  })
    .filter(([, value]) => isPlaceholder(value))
    .map(([name]) => name);

/** The Organization JSON-LD (home and About pages), for the site's home URL; the logo is the 512 px icon. */
export const organizationJsonLd = (home: string) => ({
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: site.name,
  url: home,
  logo: new URL('/icon-512.png', home).href,
  sameAs: [site.repoUrl],
});

/** In the footer of every page and in the README: the site has no tie to Amazon. */
export const AMAZON_DISCLAIMER =
  'Not affiliated with or endorsed by Amazon. Kindle Direct Publishing and KDP are trademarks of Amazon.com, Inc. or its affiliates.';
