import { defineHastPlugin } from 'satteri';
import { nbspUnits } from '../kdp/units';

const EXPRESSION = new Set(['mdxTextExpression', 'mdxFlowExpression']);

/**
 * Sätteri hast plugin: guide prose gets a no-break space between each value and its unit
 * ("0.4 in", "120 pages") and before a size's × ("6 × 9 in"), through the same helper as
 * the tools (`nbspUnits`). In MDX a value is often an expression (`{kdp.coverBleed} in`):
 * text that starts with a unit right after one joins it too. Code is left as typed.
 */
export const unitSpaces = defineHastPlugin({
  name: 'unit-spaces',
  text(node, ctx) {
    const parent = ctx.parent(node);
    if (parent?.type === 'element' && (parent.tagName === 'code' || parent.tagName === 'pre')) return;
    const previous = parent?.children[(ctx.indexOf(node) ?? 0) - 1];
    const value = nbspUnits(node.value, { afterValue: previous !== undefined && EXPRESSION.has(previous.type) });
    if (value !== node.value) return { type: 'text', value };
  },
});
