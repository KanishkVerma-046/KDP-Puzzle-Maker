/*
 * The indexing switch (`site.indexable`). Before launch every page is noindex and robots.txt
 * allows everything (a crawler must fetch a page to see its noindex) without a sitemap. At
 * launch the site-wide noindex goes, robots.txt names the sitemap, and the pages that pass
 * `noindex` themselves (404, the style guide, /guides while it is thin) keep it.
 */

/** Whether a page carries `<meta name="robots" content="noindex">`. */
export const pageNoindex = ({ indexable, page }: { indexable: boolean; page: boolean }): boolean => page || !indexable;

/** robots.txt: nothing is ever disallowed; the sitemap is listed only once the site is indexable. */
export function robotsTxt({ indexable, origin }: { indexable: boolean; origin: string | URL }): string {
  const sitemap = new URL('/sitemap-index.xml', origin).href;
  return `User-agent: *\nAllow: /\n${indexable ? `\nSitemap: ${sitemap}\n` : ''}`;
}
