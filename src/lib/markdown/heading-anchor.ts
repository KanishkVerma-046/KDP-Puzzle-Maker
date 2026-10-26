import { defineHastPlugin } from 'satteri';

const ANCHOR = /\s*\{#([a-z0-9][a-z0-9-]*)\}\s*$/;

/**
 * Sätteri hast plugin: a heading ending in `{#id}` gets that id instead of the slug of
 * its text, and the marker is removed. For anchors that must stay fixed when a heading's
 * wording changes, such as `/kdp-trim-sizes#margins`. In MDX the brace is escaped:
 * `## How KDP margins work \{#margins}`. Runs before Astro's heading ids, which keep an
 * existing id, so the table of contents uses it too.
 */
export const headingAnchor = defineHastPlugin({
  name: 'heading-anchor',
  element: {
    filter: ['h2', 'h3', 'h4', 'h5', 'h6'],
    visit(node, ctx) {
      const last = node.children.at(-1);
      if (last?.type !== 'text') return;
      const match = ANCHOR.exec(last.value);
      if (!match) return;
      ctx.setProperty(node, 'id', match[1]);
      ctx.replaceNode(last, { type: 'text', value: last.value.slice(0, match.index) });
    },
  },
});
