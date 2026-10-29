import { markdownToHtml, mdxToJs } from 'satteri';
import { describe, expect, it } from 'vitest';
import { NBSP } from '@lib/kdp';
import { unitSpaces } from './unit-spaces';

// Synchronous: unitSpaces has no async visitors.
const html = (markdown: string) => markdownToHtml(markdown, { hastPlugins: [unitSpaces] }).html;
const js = (mdx: string) => mdxToJs(mdx, { hastPlugins: [unitSpaces] }).code;
const nb = (text: string) => text.replaceAll('~', NBSP);

describe('unitSpaces', () => {
  it('joins typed values to their units in guide prose, tables and emphasis', () => {
    expect(html('A **6 × 9 in** book of 120 pages.')).toContain(nb('A <strong>6~× 9~in</strong> book of 120~pages.'));
    expect(html('| Pages | Spine |\n|---|---|\n| 120 pages | 0.27 in |')).toContain(nb('<td>0.27~in</td>'));
  });

  it('leaves code alone', () => {
    expect(html('Use `6 in` and\n\n```\n12 pt\n```')).toContain('<code>6 in</code>');
    expect(html('```\n12 pt\n```')).toContain('12 pt');
  });

  it('joins a unit to the MDX expression before it', () => {
    const code = js('export const w = 0.4\n\nSquares at least {w} in wide, {w} × {w} in.');
    // The compiled JSX keeps the text as string literals, NBSP included (raw or escaped).
    const text = code.replace(/\\(?:u00a0|xa0)/gi, NBSP);
    expect(text).toContain(nb('~in wide, '));
    expect(text).toContain(nb('~× '));
    expect(text).not.toContain(' in wide');
  });
});
