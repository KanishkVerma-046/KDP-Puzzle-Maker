/** The longest <title> a page gets: under 60 characters (docs/seo-map.md; check:seo reads it from here). */
export const TITLE_MAX = 59;

/**
 * The <title>: "Page title | Site name", or the page title alone when the site name would
 * take it past TITLE_MAX (the page's lead keyword matters more than the brand). The site
 * name alone without a page title.
 */
export function pageTitle(title: string | undefined, siteName: string): string {
  if (!title) return siteName;
  const full = `${title} | ${siteName}`;
  return full.length <= TITLE_MAX ? full : title;
}
