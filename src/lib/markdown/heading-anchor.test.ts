import { markdownToHtml } from 'satteri';
import { describe, expect, it } from 'vitest';
import { headingAnchor } from './heading-anchor';

const render = (markdown: string) => markdownToHtml(markdown, { hastPlugins: [headingAnchor] }).html.trim();

describe('headingAnchor', () => {
  it('sets the id from a trailing {#id} and removes the marker', () => {
    expect(render('## How KDP margins work {#margins}')).toBe('<h2 id="margins">How KDP margins work</h2>');
  });

  it('keeps the rest of the heading, inline markup included', () => {
    expect(render('### The `gutter` band {#gutter-band}')).toBe(
      '<h3 id="gutter-band">The <code>gutter</code> band</h3>',
    );
  });

  it('leaves headings without a marker, and markers that are not at the end, alone', () => {
    expect(render('## Margins')).toBe('<h2>Margins</h2>');
    expect(render('## Use {#margins} here')).toBe('<h2>Use {#margins} here</h2>');
  });
});
