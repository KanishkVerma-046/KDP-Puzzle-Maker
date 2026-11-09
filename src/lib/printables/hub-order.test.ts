import { getContainerRenderer as mdxRenderer } from '@astrojs/mdx/container-renderer';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { loadRenderers } from 'astro:container';
import { describe, expect, it } from 'vitest';
import { mazePrintablePages } from '@config/nav';
import MazesHub from '../../content/printable-pages/printable-mazes.mdx';
import { printableSets, setsForPage } from './catalog';

/*
 * The maze hub lists every subpage's sets (its #all list); each subpage shows them as cards
 * in setsForPage order (PrintablesLayout). Both must read the same way.
 */
describe('printable set order', () => {
  it('lists each subpage’s sets on the maze hub in the order the subpage shows them', async () => {
    const container = await AstroContainer.create({ renderers: await loadRenderers([mdxRenderer()]) });
    const html = await container.renderToString(MazesHub);
    for (const link of mazePrintablePages) {
      const anchors = [...html.matchAll(new RegExp(`href="${link.href}#([a-z0-9-]+)"`, 'g'))].map((m) => m[1]);
      const cards = setsForPage(link.href).map((set) => set.id);
      expect(cards.length, link.href).toBeGreaterThan(1);
      expect(anchors, link.href).toEqual(cards);
    }
  });

  it('numbers each page’s cards from 1 with no gaps', () => {
    for (const page of new Set(printableSets().map((s) => s.page))) expect(setsForPage(page).map((s) => s.order)).toEqual(setsForPage(page).map((_, i) => i + 1));
  });
});
