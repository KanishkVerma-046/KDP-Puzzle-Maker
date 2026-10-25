// @ts-check
import { defineConfig, fontProviders } from 'astro/config';

import preact from '@astrojs/preact';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';

import { site } from './src/config/site.ts';

// https://astro.build/config
export default defineConfig({
  site: site.url,
  // URLs have no trailing slash: /word-search-maker is built as word-search-maker.html,
  // which Cloudflare Pages serves at /word-search-maker (and redirects the slash form).
  // URLs are locked once published; changing one needs a 301 redirect.
  trailingSlash: 'never',
  build: { format: 'file' },
  integrations: [
    // The style guide is noindex and stays out of the sitemap (robots.txt disallows it too).
    sitemap({ filter: (page) => !/\/styleguide\/?$/.test(new URL(page).pathname) }),
    preact(),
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
