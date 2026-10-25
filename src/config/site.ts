/**
 * Site-wide settings. If you run your own copy of this site, replace these
 * values (especially `adsensePublisherId`) with your own.
 */
export interface SiteConfig {
  /** Display name used in titles, header and footer. */
  name: string;
  /** Canonical origin, no trailing slash. Used for sitemap and canonical URLs. */
  url: string;
  /** Public source repository. */
  repoUrl: string;
  /**
   * Google AdSense publisher ID, e.g. "ca-pub-1234567890123456".
   * While null, every <AdSlot> renders nothing and no ad script loads.
   */
  adsensePublisherId: string | null;
}

export const site: SiteConfig = {
  name: 'Puzzle Book Maker',
  url: 'https://example.com',
  repoUrl: 'https://github.com/KanishkVerma-046/KDP-Puzzle-Maker',
  adsensePublisherId: null,
};
