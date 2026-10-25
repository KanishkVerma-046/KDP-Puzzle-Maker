import type { APIRoute } from 'astro';

// Built from `site` (src/config/site.ts) so the sitemap URL follows the domain.
// /styleguide is an internal page (also noindex and left out of the sitemap).
export const GET: APIRoute = ({ site }) => {
  const sitemap = new URL('sitemap-index.xml', site);
  return new Response(`User-agent: *\nAllow: /\nDisallow: /styleguide\n\nSitemap: ${sitemap.href}\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
