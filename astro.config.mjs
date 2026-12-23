// @ts-check
import { defineConfig, fontProviders } from 'astro/config';

import { satteri } from '@astrojs/markdown-satteri';
import mdx from '@astrojs/mdx';
import preact from '@astrojs/preact';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';

import { astroCsp } from './src/config/headers.ts';
import { SITEMAP_FILENAME_BASE } from './src/config/indexing.ts';
import { site, siteFeatures } from './src/config/site.ts';
import { countGuides, sitemapFilter } from './src/config/sitemap.ts';
import { launchFiles } from './src/integrations/launch-files.ts';
import { ogImages } from './src/integrations/og-images.ts';
import { thirdPartyNotices } from './src/integrations/third-party-notices.ts';
import { headingAnchor } from './src/lib/markdown/heading-anchor.ts';
import { tableScroll } from './src/lib/markdown/table-scroll.ts';
import { unitSpaces } from './src/lib/markdown/unit-spaces.ts';

// https://astro.build/config
export default defineConfig({
  site: site.url,
  // URLs have no trailing slash: /word-search-maker is built as word-search-maker.html,
  // which Cloudflare Pages serves at /word-search-maker (and redirects the slash form).
  // URLs are locked once published; changing one needs a 301 redirect.
  trailingSlash: 'never',
  // Stylesheets are always files: Astro's CSP misses a small scoped style it inlines from
  // a component inside MDX (EmbeddedTool), and a file needs no hash.
  build: { format: 'file', inlineStylesheets: 'never' },
  // Content-Security-Policy: a <meta> on each page with hashes of its scripts and styles
  // (src/config/headers.ts, which also writes the _headers file through launchFiles).
  security: { csp: astroCsp(siteFeatures) },
  // Markdown and MDX go through Sätteri (Astro's default processor). headingAnchor gives
  // headings ending in {#id} a fixed id; tableScroll wraps tables in Prose's focusable
  // scrolling region; unitSpaces puts no-break spaces between values and units.
  // No syntax highlighting: the copy has no code blocks, and Shiki's inline styles would
  // need 'unsafe-inline' in the CSP.
  markdown: {
    processor: satteri({ hastPlugins: [headingAnchor, tableScroll, unitSpaces] }),
    syntaxHighlight: false,
  },
  integrations: [
    // The style guide is noindex and stays out of the sitemap; so does /guides while it
    // lists fewer than three guides (src/config/sitemap.ts).
    // robots.txt names its index file from the same base (src/config/indexing.ts); launchFiles,
    // which must stay after it, renames sitemap-index.xml to sitemap.xml.
    sitemap({ filenameBase: SITEMAP_FILENAME_BASE, filter: sitemapFilter(countGuides()) }),
    preact(),
    // Tool guide copy (src/content/tool-guides) is MDX, so it can import KDP values.
    mdx(),
    // _headers, security.txt and (with AdSense) ads.txt, from site.ts.
    launchFiles(),
    // An Open Graph image for each page in the sitemap, from the built pages (src/config/og.ts).
    ogImages(),
    // /third-party-licences.txt, from the packages in the client bundle.
    thirdPartyNotices(),
  ],
  // Geist and Geist Mono (SIL OFL), committed in src/assets/fonts with OFL.txt: one
  // variable woff2 per family, latin subset (Latin-1 covers common accented letters;
  // others fall back to the system font).
  fonts: [
    {
      provider: fontProviders.local(),
      name: 'Geist',
      cssVariable: '--font-geist',
      fallbacks: ['Arial', 'sans-serif'],
      options: {
        variants: [
          {
            src: ['./src/assets/fonts/geist-latin-wght-normal.woff2'],
            weight: '100 900',
            style: 'normal',
            display: 'swap',
          },
        ],
      },
    },
    {
      provider: fontProviders.local(),
      name: 'Geist Mono',
      cssVariable: '--font-geist-mono',
      fallbacks: ['ui-monospace', 'monospace'],
      options: {
        variants: [
          {
            src: ['./src/assets/fonts/geist-mono-latin-wght-normal.woff2'],
            weight: '100 900',
            style: 'normal',
            display: 'swap',
          },
        ],
      },
    },
  ],
  vite: {
    plugins: [tailwindcss()],
  },
});
