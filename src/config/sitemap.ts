import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { allNavLinks } from './nav';

/*
 * Which pages are listed in the sitemap, and when the /guides index is indexable. Used by
 * astro.config.mjs (the sitemap filter, which runs before content collections load, so it
 * counts the guide files itself) and by src/pages/guides.astro (noindex).
 */

/** Below this many guides the /guides index is a thin list: noindex and out of the sitemap. */
export const GUIDES_INDEX_MIN_GUIDES = 3;

export const guidesIndexIndexable = (guideCount: number): boolean => guideCount >= GUIDES_INDEX_MIN_GUIDES;

/**
 * The number of guides in src/content/guides (one MDX file each), from the project root:
 * astro.config.mjs may be bundled elsewhere first, so `import.meta.url` isn't reliable.
 */
export function countGuides(root = process.cwd()): number {
  const dir = join(root, 'src/content/guides');
  return readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.mdx')).length;
}

const pathOf = (page: string) => new URL(page).pathname.replace(/\/$/, '');

/** Routes still 'planned' in nav.ts: a page may exist before it is live (the book builder before T16b). */
const planned = new Set(allNavLinks.filter((link) => link.status === 'planned').map((link) => link.href.split('#')[0]));

/** The sitemap filter: the style guide and planned routes never, /guides only once it is indexable. */
export function sitemapFilter(guideCount: number): (page: string) => boolean {
  return (page) => {
    const path = pathOf(page);
    if (path === '/styleguide' || planned.has(path)) return false;
    if (path === '/guides') return guidesIndexIndexable(guideCount);
    return true;
  };
}
