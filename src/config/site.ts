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
};

/** In the footer of every page and in the README: the site has no tie to Amazon. */
export const AMAZON_DISCLAIMER =
  'Not affiliated with or endorsed by Amazon. Kindle Direct Publishing and KDP are trademarks of Amazon.com, Inc. or its affiliates.';
