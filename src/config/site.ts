/**
 * Site-wide settings. If you run your own copy of this site, replace these
 * values (especially `adsensePublisherId`) with your own.
 */
export interface SiteConfig {
  /** Display name used in titles, header and footer. */
  name: string;
  /** One-line description: home page meta description and social cards. */
  description: string;
  /** Canonical origin, no trailing slash. Used for sitemap and canonical URLs. */
  url: string;
  /** Public source repository. */
  repoUrl: string;
  /**
   * Google AdSense publisher ID, e.g. "ca-pub-1234567890123456".
   * While null, every <AdSlot> renders nothing and no ad script loads.
   */
  adsensePublisherId: string | null;
  /**
   * While false, every page is noindex and robots.txt lists no sitemap, so a
   * pre-launch deploy stays out of search results. Set true at launch.
   */
  indexable: boolean;
  /** Byline for guides (Article JSON-LD). */
  author: { type: 'Organization' | 'Person'; name: string; url: string };
  /**
   * Who runs the site: the About, Contact and Privacy pages, and the copyright line in
   * src/lib/puzzles/LICENSE (a test keeps the two in step). A value in [square brackets] is a
   * placeholder (`isPlaceholder`): pages show it as it is, and a test fails while the site is
   * indexable with one left.
   */
  owner: { name: string; email: string };
  /** The custom domain, once bought (T18b). Until then `url` stays the pages.dev address. */
  domain: string;
  /** Whose law governs the Terms (“the laws of …”): the owner's choice, ideally with advice. */
  governingLaw: string;
}

export const site: SiteConfig = {
  name: 'Puzzle Book Maker',
  description:
    'Free, open-source puzzle book maker for Amazon KDP. Make print-ready word search, sudoku and maze interiors in your browser.',
  url: 'https://kdp-puzzle-maker.pages.dev',
  repoUrl: 'https://github.com/KanishkVerma-046/KDP-Puzzle-Maker',
  adsensePublisherId: null,
  indexable: false,
  // Placeholder until the brand name is chosen (see CLAUDE.md, pending decisions).
  author: { type: 'Organization', name: 'Puzzle Book Maker', url: 'https://kdp-puzzle-maker.pages.dev' },
  // TODO(owner): your name and the public contact address (docs/launch.md).
  owner: { name: '[YOUR NAME]', email: '[CONTACT EMAIL]' },
  // TODO(owner, T18b): the domain; then set `url` to it.
  domain: '[DOMAIN]',
  // TODO(owner): the governing law for /terms, e.g. a country or state (have it reviewed).
  governingLaw: '[GOVERNING LAW]',
};

/** True for a value still in [square brackets]: an owner detail not decided yet. */
export const isPlaceholder = (value: string): boolean => /^\[[^\]]*\]$/.test(value);

/** Every owner detail still a placeholder, by name. */
export const sitePlaceholders = (): string[] =>
  Object.entries({
    'owner.name': site.owner.name,
    'owner.email': site.owner.email,
    domain: site.domain,
    governingLaw: site.governingLaw,
  })
    .filter(([, value]) => isPlaceholder(value))
    .map(([name]) => name);

/** The Organization JSON-LD (home and About pages), for the site's home URL. No logo until the brand is chosen. */
export const organizationJsonLd = (url: string) => ({
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: site.name,
  url,
  sameAs: [site.repoUrl],
});

/** In the footer of every page and in the README: the site has no tie to Amazon. */
export const AMAZON_DISCLAIMER =
  'Not affiliated with or endorsed by Amazon. Kindle Direct Publishing and KDP are trademarks of Amazon.com, Inc. or its affiliates.';
