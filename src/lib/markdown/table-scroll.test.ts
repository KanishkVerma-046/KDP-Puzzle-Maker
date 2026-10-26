import { markdownToHtml } from 'satteri';
import { describe, expect, it } from 'vitest';
import { tableScroll } from './table-scroll';

// Synchronous: tableScroll has no async visitors.
const render = (markdown: string) => markdownToHtml(markdown, { hastPlugins: [tableScroll] }).html;

const table = '| Pages | Spine |\n|---|---|\n| 120 | 0.27 in |';

describe('tableScroll', () => {
  it('wraps a table in a focusable scrolling region named after the heading above it', () => {
    const html = render(`## Spine width by page count\n\nSome text.\n\n${table}`);
    expect(html).toMatch(
      /<div class="table-scroll" role="region" tabindex="0" aria-label="Spine width by page count"><table>[\s\S]*<\/table><\/div>/,
    );
  });

  it('falls back to a generic name when no heading comes before the table', () => {
    expect(render(table)).toContain('aria-label="Table"');
  });

  it('escapes quotes and ampersands from the heading in the attribute', () => {
    // The code span keeps "<limits>" as text (bare, Markdown would treat it as HTML). A
    // "<" needs no escaping inside a quoted attribute value.
    expect(render(`## Paper "factors" & \`<limits>\`\n\n${table}`)).toContain(
      'aria-label="Paper &quot;factors&quot; &amp; <limits>"',
    );
  });

  it('wraps every table once', () => {
    const html = render(`## One\n\n${table}\n\n## Two\n\n${table}`);
    expect(html.match(/class="table-scroll"/g)).toHaveLength(2);
    expect(html).toContain('aria-label="One"');
    expect(html).toContain('aria-label="Two"');
  });
});
