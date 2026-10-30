import type { APIRoute } from 'astro';
import { robotsTxt } from '@config/indexing';
import { site } from '@config/site';

// Built from `site` (src/config/site.ts), so the sitemap URL follows the domain and the
// indexing switch (src/config/indexing.ts). /styleguide is not disallowed: crawlers must be
// able to fetch it to see its noindex.
export const GET: APIRoute = ({ site: origin }) =>
  new Response(robotsTxt({ indexable: site.indexable, origin: origin ?? site.url }), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
