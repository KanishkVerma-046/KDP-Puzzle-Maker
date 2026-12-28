import type { OgDrawing } from '../../config/og';
import { OG_SIZE } from '../../config/og';

/*
 * The Open Graph card as an SVG string, from parts of a built page (pure; the integration in
 * src/integrations/og-images.ts reads the files, measures text and renders the PNG). Relative
 * imports only: astro.config.mjs loads this before path aliases exist.
 *
 * The drawings are the SVGs the pages render, styled with Tailwind classes. The rasterizer
 * knows no Tailwind, so `svgClassCss` turns the few utility classes they use into plain CSS,
 * with colours from the light theme's tokens in global.css.
 */

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export const decodeHtml = (s: string): string =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === '#') return String.fromCodePoint(code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : Number(code.slice(1)));
    return ENTITIES[code.toLowerCase()] ?? whole;
  });

export const escapeXml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Visible text of an HTML fragment, spaces collapsed. */
export const htmlText = (html: string): string => decodeHtml(html.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();

/** The page's H1 text, or null. */
export function pageHeading(html: string): string | null {
  const match = /<h1\b[^>]*>([\s\S]*?)<\/h1>/.exec(html);
  return match ? htmlText(match[1]!) : null;
}

/** The first <svg>…</svg> whose opening tag contains `match` (drawings hold no nested <svg>). */
export function findSvg(html: string, match: string): string | null {
  for (const m of html.matchAll(/<svg\b[^>]*>/g)) {
    if (!m[0].includes(match)) continue;
    const end = html.indexOf('</svg>', m.index);
    return end === -1 ? null : html.slice(m.index, end + '</svg>'.length);
  }
  return null;
}

/** The light theme's colour tokens from global.css (the first value of each --color-*). */
export function lightTokens(css: string): Record<string, string> {
  const tokens: Record<string, string> = {};
  for (const [, name, value] of css.matchAll(/--color-([a-z0-9-]+):\s*(#[0-9a-f]{3,8})\s*;/gi)) tokens[name!] ??= value!;
  return tokens;
}

const cssClass = (name: string) => `.${name.replace(/([^a-zA-Z0-9_-])/g, '\\$1')}`;

const WEIGHTS: Record<string, number> = { normal: 400, medium: 500, semibold: 600, bold: 700 };

/** Plain CSS for the Tailwind utilities a drawing uses: colours, font size and weight, opacity. */
export function svgClassCss(svg: string, tokens: Record<string, string>): string {
  const classes = new Set([...svg.matchAll(/\bclass="([^"]*)"/g)].flatMap((m) => m[1]!.split(/\s+/).filter(Boolean)));
  const rules: string[] = [];
  for (const name of classes) {
    let decl: string | null = null;
    let m: RegExpExecArray | null;
    if (name === 'fill-current') decl = 'fill:currentColor';
    // Without a rule the rasterizer fills a shape black.
    else if ((m = /^(fill|stroke)-none$/.exec(name))) decl = `${m[1]}:none`;
    else if ((m = /^(fill|stroke|text)-([a-z0-9-]+)$/.exec(name)) && tokens[m[2]!]) {
      decl = `${m[1] === 'text' ? 'color' : m[1]}:${tokens[m[2]!]}`;
    } else if ((m = /^text-\[(\d+(?:\.\d+)?)px\]$/.exec(name))) decl = `font-size:${m[1]}px`;
    else if ((m = /^font-(normal|medium|semibold|bold)$/.exec(name))) decl = `font-weight:${WEIGHTS[m[1]!]}`;
    else if ((m = /^opacity-(\d+)$/.exec(name))) decl = `opacity:${Number(m[1]) / 100}`;
    if (decl) rules.push(`${cssClass(name)}{${decl}}`);
  }
  return rules.join('');
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The SVG's own viewBox size. */
export function viewBoxSize(svg: string): { width: number; height: number } {
  const box = /viewBox="([^"]+)"/.exec(svg)?.[1]?.split(/[\s,]+/).map(Number);
  if (!box || box.length !== 4) throw new Error('An Open Graph drawing needs a viewBox.');
  return { width: box[2]!, height: box[3]! };
}

/** The largest box of the SVG's aspect ratio inside `area`, centred. */
export function fitBox(svg: string, area: Box): Box {
  const { width, height } = viewBoxSize(svg);
  const scale = Math.min(area.width / width, area.height / height);
  const w = width * scale;
  const h = height * scale;
  return { x: area.x + (area.width - w) / 2, y: area.y + (area.height - h) / 2, width: w, height: h };
}

/**
 * The SVG placed at `box` inside the card: its root keeps the viewBox and drawing attributes
 * (font-size, fill, stroke) and drops page-only ones (class, ARIA, size); HTML-only entities
 * become numeric so the result is valid XML.
 */
export function embedSvg(svg: string, box: Box): string {
  const open = /^<svg\b([^>]*)>/.exec(svg)!;
  const keep = [...open[1]!.matchAll(/\s([a-zA-Z:-]+)="([^"]*)"/g)]
    .filter(([, name]) => /^(viewBox|font-size|font-family|fill|stroke|stroke-width|text-anchor|color)$/.test(name!))
    .map(([, name, value]) => ` ${name}="${value}"`)
    .join('');
  const body = svg.slice(open[0].length, -'</svg>'.length).replace(/&nbsp;/g, '&#160;');
  return `<svg x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}"${keep}>${body}</svg>`;
}

/** Fonts in the drawings, as the rasterizer knows them: Geist is the only sans and mono here. */
export const normaliseFonts = (svg: string): string =>
  svg.replace(/font-family="[^"]*"/g, (attr) => (/atkinson/i.test(attr) ? 'font-family="Atkinson Hyperlegible"' : 'font-family="Geist"'));

/**
 * The H1 broken into at most `maxLines` lines no wider than `width`, at the largest of
 * `sizes` that allows it. `measure` gives a line's width at a size.
 */
export function wrapTitle(
  text: string,
  measure: (line: string, size: number) => number,
  { width, sizes, maxLines }: { width: number; sizes: readonly number[]; maxLines: number },
): { size: number; lines: string[] } {
  for (const size of sizes) {
    const lines: string[] = [];
    let line = '';
    let fits = true;
    for (const word of text.split(' ')) {
      const candidate = line ? `${line} ${word}` : word;
      if (measure(candidate, size) <= width) line = candidate;
      else if (!line || measure(word, size) > width) {
        fits = false;
        break;
      } else {
        lines.push(line);
        line = word;
      }
    }
    if (line) lines.push(line);
    if (fits && lines.length <= maxLines) return { size, lines };
  }
  throw new Error(`The heading “${text}” doesn’t fit an Open Graph image in ${maxLines} lines.`);
}

/** Card layout, in pixels. */
export const CARD = {
  margin: 80,
  textWidth: 540,
  titleSizes: [66, 60, 54, 48, 44] as const,
  titleMaxLines: 4,
  lineHeight: 1.12,
  drawing: { x: 690, y: 48, width: 440, height: 534 } satisfies Box,
} as const;

export interface CardParts {
  heading: string;
  title: { size: number; lines: string[] };
  siteName: string;
  host: string;
  /** The brand mark's drawing (inside its 32 × 32 viewBox), in currentColor. */
  mark: string;
  tokens: Record<string, string>;
  /** Drawings by source, already found in their pages; null for the brand mark. */
  drawing: { spec: OgDrawing; svgs: string[] } | null;
}

/** A printed page: white, with a hairline border and a soft shadow, optionally turned. */
const page = (svg: string, box: Box, border: string, rotate = 0): string => {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  return `<g transform="rotate(${rotate} ${cx} ${cy})">
    <rect x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}" fill="#ffffff" filter="url(#shadow)"/>
    ${embedSvg(svg, box)}
    <rect x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}" fill="none" stroke="${border}" stroke-width="1"/>
  </g>`;
};

function drawingMarkup(parts: CardParts): string {
  const area = CARD.drawing;
  const { drawing, tokens } = parts;
  if (!drawing) {
    // The brand mark, large, where other cards have a drawing.
    const size = 240;
    return `<g transform="translate(${area.x + (area.width - size) / 2} ${area.y + (area.height - size) / 2}) scale(${size / 32})" color="${tokens.ink}">${parts.mark}</g>`;
  }
  const { spec, svgs } = drawing;
  if (spec.kind === 'single') {
    const inset = spec.paper ? 36 : 0;
    const box = fitBox(svgs[0]!, { x: area.x + inset, y: area.y + inset, width: area.width - 2 * inset, height: area.height - 2 * inset });
    return spec.paper ? page(svgs[0]!, box, tokens.border!) : embedSvg(svgs[0]!, box);
  }
  // A fan of printed pages: the last source on top, upright; the others turned out behind it.
  const height = area.height * 0.72;
  const angles = [-9, 9, 0];
  const shifts = [-62, 62, 0];
  return svgs
    .map((svg, i) => {
      const { width: w, height: h } = viewBoxSize(svg);
      const width = (w / h) * height;
      const box = { x: area.x + (area.width - width) / 2 + shifts[i]!, y: area.y + (area.height - height) / 2, width, height };
      return page(svg, box, tokens.border!, angles[i]);
    })
    .join('');
}

/** The whole card as one SVG document. */
export function cardSvg(parts: CardParts): string {
  const { width, height } = OG_SIZE;
  const { tokens, title } = parts;
  const m = CARD.margin;
  const lineGap = title.size * CARD.lineHeight;
  // The title block sits centred between the site name and the address.
  const blockHeight = lineGap * (title.lines.length - 1) + title.size * 0.74;
  const top = 150 + (390 - blockHeight) / 2;
  const titleLines = title.lines
    .map((line, i) => `<text x="${m}" y="${(top + title.size * 0.74 + i * lineGap).toFixed(1)}">${escapeXml(line)}</text>`)
    .join('');
  const css = svgClassCss((parts.drawing?.svgs ?? []).join(''), tokens);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <title>${escapeXml(parts.heading)}</title>
  <style>${css}</style>
  <defs><filter id="shadow" x="-10%" y="-10%" width="120%" height="120%"><feDropShadow dx="0" dy="6" stdDeviation="10" flood-color="#000000" flood-opacity="0.12"/></filter></defs>
  <rect width="${width}" height="${height}" fill="${tokens.canvas}"/>
  <g transform="translate(${m} 76) scale(1.5)" color="${tokens.ink}">${parts.mark}</g>
  <text x="${m + 66}" y="111" font-family="Geist" font-weight="600" font-size="30" fill="${tokens.ink}">${escapeXml(parts.siteName)}</text>
  <g font-family="Geist" font-weight="600" font-size="${title.size}" letter-spacing="${-title.size * 0.02}" fill="${tokens.ink}">${titleLines}</g>
  <text x="${m}" y="${height - 70}" font-family="Geist" font-weight="500" font-size="26" fill="${tokens.mute}">${escapeXml(parts.host)}</text>
  ${drawingMarkup(parts)}
</svg>`;
}
