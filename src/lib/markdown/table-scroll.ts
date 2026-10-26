import { defineHastPlugin } from 'satteri';

// Enough for a double-quoted attribute value in the raw wrapper HTML.
const escapeAttribute = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

/**
 * Sätteri hast plugin (Astro's Markdown and MDX processor): wraps every table in the
 * focusable scrolling region Prose styles, so a wide table scrolls sideways instead of
 * the page. The region is named after the nearest heading before the table.
 */
export const tableScroll = defineHastPlugin({
  name: 'table-scroll',
  element: {
    filter: ['table'],
    visit(node, ctx) {
      const parent = ctx.parent(node);
      const index = ctx.indexOf(node) ?? 0;
      let label = 'Table';
      for (let i = index - 1; parent && i >= 0; i--) {
        const sibling = parent.children[i];
        if (sibling?.type === 'element' && /^h[1-6]$/.test(sibling.tagName)) {
          label = ctx.textContent(sibling).trim() || label;
          break;
        }
      }
      ctx.wrapNode(node, {
        raw: `<div class="table-scroll" role="region" tabindex="0" aria-label="${escapeAttribute(label)}"></div>`,
      });
    },
  },
});
