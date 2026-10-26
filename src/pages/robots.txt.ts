import type { APIRoute } from 'astro';

// Built from `site` (src/config/site.ts) so the sitemap URL follows the domain.
// /styleguide is not disallowed: crawlers must be able to fetch it to see its noindex.
// It is also left out of the sitemap.
export const GET: APIRoute = ({ site }) => {
  const sitemap = new URL('sitemap-index.xml', site);
  return new Response(`User-agent: *\nAllow: /\n\nSitemap: ${sitemap.href}\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
