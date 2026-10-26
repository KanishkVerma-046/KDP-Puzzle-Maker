import type { APIRoute } from 'astro';
import { site } from '@config/site';

// Built from `site` (src/config/site.ts) so the sitemap URL follows the domain.
// /styleguide is not disallowed: crawlers must be able to fetch it to see its noindex.
// It is also left out of the sitemap. Before launch (`site.indexable` false) every page
// is noindex, so crawling stays allowed (crawlers must see that) and no sitemap is listed.
export const GET: APIRoute = ({ site: origin }) => {
  const sitemap = new URL('sitemap-index.xml', origin);
  const sitemapLine = site.indexable ? `\nSitemap: ${sitemap.href}\n` : '';
  return new Response(`User-agent: *\nAllow: /\n${sitemapLine}`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
