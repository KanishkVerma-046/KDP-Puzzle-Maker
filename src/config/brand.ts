/*
 * Brand colours outside CSS: the browser chrome (theme-color), the web manifest, the icons
 * and the social images. Each mirrors a token in src/styles/global.css (a test keeps them
 * equal), light and dark. The mark itself is src/assets/brand/mark.svg (`npm run icons`).
 */
export const BRAND_COLORS = {
  /** --color-canvas: page background, browser chrome, icon tiles. */
  canvas: { light: '#fafafa', dark: '#0a0a0a' },
  /** --color-ink: the mark and headings. */
  ink: { light: '#171717', dark: '#ededed' },
} as const;

/** The mark's viewBox and drawing (without its <svg> wrapper or comments), from mark.svg's source. */
export function markParts(source: string): { viewBox: string; body: string } {
  const viewBox = /viewBox="([^"]+)"/.exec(source)?.[1];
  if (!viewBox) throw new Error('src/assets/brand/mark.svg needs a viewBox.');
  const body = source
    .replace(/^[\s\S]*?<svg[^>]*>/, '')
    .replace(/<\/svg>\s*$/, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\n\s*\n/g, '\n')
    .trim();
  return { viewBox, body };
}
