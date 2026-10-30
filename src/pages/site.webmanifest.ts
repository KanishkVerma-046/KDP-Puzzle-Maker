import type { APIRoute } from 'astro';
import { BRAND_COLORS } from '@config/brand';
import { site } from '@config/site';

// The web app manifest, named from site.ts; the icons come from `npm run icons`. The site is
// a website, not an app: it opens in the browser as usual.
export const GET: APIRoute = () =>
  new Response(
    JSON.stringify(
      {
        name: site.name,
        short_name: site.name,
        description: site.description,
        start_url: '/',
        scope: '/',
        display: 'browser',
        background_color: BRAND_COLORS.canvas.light,
        theme_color: BRAND_COLORS.canvas.light,
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      null,
      2,
    ),
    { headers: { 'Content-Type': 'application/manifest+json' } },
  );
