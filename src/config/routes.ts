/**
 * Route policy: no trailing slash (`trailingSlash: 'never'`, `build.format: 'file'`
 * in astro.config.mjs). URLs are locked once published; changing one needs a 301.
 *
 * At build time `Astro.url.pathname` ends in `.html` (`/word-search-maker.html`,
 * `/index.html`); in dev it doesn't. `routePath` turns either into the public URL.
 */
export function routePath(pathname: string): string {
  const path = pathname
    .replace(/\.html$/, '')
    .replace(/\/index$/, '')
    .replace(/\/+$/, '');
  return path === '' ? '/' : path;
}
