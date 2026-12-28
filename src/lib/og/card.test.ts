import { describe, expect, it } from 'vitest';
import { OG_DRAWINGS, ogImagePath } from '../../config/og';
import { cardSvg, embedSvg, findSvg, fitBox, lightTokens, normaliseFonts, pageHeading, svgClassCss, wrapTitle } from './card';

describe('ogImagePath', () => {
  it('names each image after its page', () => {
    expect(ogImagePath('/')).toBe('/og/index.png');
    expect(ogImagePath('/word-search-maker')).toBe('/og/word-search-maker.png');
  });
});

describe('reading a built page', () => {
  const html = `<h1 class="x">Free <em>word</em>&nbsp;search &amp; more</h1>
    <svg width="14" viewBox="0 0 24 24"><path d="M0 0"/></svg>
    <svg viewBox="0 0 612 792" role="img" class="block grayscale" font-size="12"><rect class="fill-paper"/></svg>`;

  it('takes the H1 as text', () => {
    expect(pageHeading(html)).toBe('Free word search & more');
    expect(pageHeading('<p>none</p>')).toBeNull();
  });

  it('finds the first <svg> whose opening tag matches', () => {
    expect(findSvg(html, 'grayscale')).toMatch(/^<svg viewBox="0 0 612 792"[\s\S]*<\/svg>$/);
    expect(findSvg(html, 'nothing')).toBeNull();
  });

  it('places it in the card, keeping drawing attributes and dropping page ones', () => {
    const svg = findSvg(html, 'grayscale')!;
    const out = embedSvg(svg, { x: 10, y: 20, width: 306, height: 396 });
    expect(out).toMatch(/^<svg x="10" y="20" width="306" height="396" viewBox="0 0 612 792" font-size="12">/);
    expect(out).not.toMatch(/role=|grayscale/);
  });

  it('fits a drawing inside an area, centred, keeping its shape', () => {
    expect(fitBox('<svg viewBox="0 0 100 200">', { x: 0, y: 0, width: 100, height: 100 })).toEqual({ x: 25, y: 0, width: 50, height: 100 });
  });

  it('sets every drawing font to one the rasterizer has', () => {
    expect(normaliseFonts('<text font-family="var(--font-sans)">')).toBe('<text font-family="Geist">');
    expect(normaliseFonts('<text font-family="&quot;KPM Atkinson Hyperlegible&quot;, var(--font-sans)">')).toBe(
      '<text font-family="Atkinson Hyperlegible">',
    );
  });
});

describe('svgClassCss', () => {
  const tokens = lightTokens('--color-ink: #171717; --color-paper: #ffffff; --color-mute: #6b6b6b; --color-ink: #ededed;');

  // The rasterizer's default fill is black: an outlined square must say it has none.
  it('keeps unfilled shapes unfilled', () => {
    expect(svgClassCss('<path class="fill-none stroke-ink"/><path class="stroke-none"/>', tokens)).toBe('.fill-none{fill:none}.stroke-ink{stroke:#171717}.stroke-none{stroke:none}');
  });

  it('reads the light value of each token', () => {
    expect(tokens).toEqual({ ink: '#171717', paper: '#ffffff', mute: '#6b6b6b' });
  });

  it('turns the utilities the drawings use into plain CSS, and ignores the rest', () => {
    const css = svgClassCss('<g class="fill-paper stroke-ink text-ink fill-current text-[13px] font-semibold opacity-25 block w-full fill-nope">', tokens);
    expect(css).toBe(
      '.fill-paper{fill:#ffffff}.stroke-ink{stroke:#171717}.text-ink{color:#171717}.fill-current{fill:currentColor}' +
        '.text-\\[13px\\]{font-size:13px}.font-semibold{font-weight:600}.opacity-25{opacity:0.25}',
    );
  });
});

describe('wrapTitle', () => {
  // 10 px a character at size 10, scaling with size.
  const measure = (line: string, size: number) => line.length * size;

  it('uses the largest size that fits the line limit', () => {
    expect(wrapTitle('aaaa bbbb cccc', measure, { width: 100, sizes: [20, 10], maxLines: 2 })).toEqual({ size: 10, lines: ['aaaa bbbb', 'cccc'] });
    expect(wrapTitle('aaaa bbbb', measure, { width: 100, sizes: [20, 10], maxLines: 2 })).toEqual({ size: 20, lines: ['aaaa', 'bbbb'] });
  });

  it('fails rather than overflow', () => {
    expect(() => wrapTitle('aaaaaaaaaaaaaaaa', measure, { width: 100, sizes: [10], maxLines: 4 })).toThrow(/doesn’t fit/);
  });
});

describe('cardSvg', () => {
  const tokens = { canvas: '#fafafa', ink: '#171717', mute: '#6b6b6b', border: '#ebebeb' };
  const base = { heading: 'A & B', title: { size: 60, lines: ['A & B'] }, siteName: 'Site', host: 'example.com', mark: '<rect/>', tokens };

  it('is one escaped SVG document with the heading, site name and address', () => {
    const svg = cardSvg({ ...base, drawing: null });
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="1200" height="630"/);
    expect(svg).toContain('>A &amp; B</text>');
    expect(svg).toContain('>Site</text>');
    expect(svg).toContain('>example.com</text>');
  });

  it('draws a fan of pages, the last on top', () => {
    const page = '<svg viewBox="0 0 612 792"><rect class="fill-paper"/></svg>';
    const svg = cardSvg({ ...base, drawing: { spec: OG_DRAWINGS['/book-builder']!, svgs: [page, page, page] } });
    expect(svg.match(/rotate\(/g)).toHaveLength(3);
    expect(svg).toContain('rotate(0 ');
  });
});
