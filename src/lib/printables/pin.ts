import { escapeXml, fitBox, embedSvg, wrapTitle } from '@lib/og/card';

/*
 * A printable's Pinterest pin (1000 × 1500, Pinterest's 2:3), as an SVG for resvg: the
 * site's mark and name, the set's title, one line of facts, and the puzzle page itself
 * (the preview SVG) on white paper with a soft shadow, then the site's address. Ink on the
 * light canvas, like the Open Graph cards.
 */

export const PIN_SIZE = { width: 1000, height: 1500 } as const;

/** Pins stay light enough for Pinterest and for anyone saving one. */
export const PIN_MAX_BYTES = 400 * 1024;

const PIN = {
  margin: 80,
  titleWidth: 840,
  titleSizes: [80, 72, 64, 58, 52] as const,
  titleMaxLines: 3,
  lineHeight: 1.1,
  page: { x: 80, width: 840, bottom: 1370 },
} as const;

export interface PinParts {
  title: string;
  /** "Free printable PDF · Answer key included". */
  facts: string;
  siteName: string;
  host: string;
  /** The brand mark's drawing (inside its 32 × 32 viewBox), in currentColor. */
  mark: string;
  tokens: Record<string, string>;
  /** The puzzle page's preview SVG (pageSvg). */
  page: string;
  /** A line's width at a size, in pixels (Geist SemiBold, with the title's tracking). */
  measure: (line: string, size: number) => number;
}

export function pinSvg(parts: PinParts): string {
  const { width, height } = PIN_SIZE;
  const { tokens } = parts;
  const m = PIN.margin;
  const title = wrapTitle(parts.title, parts.measure, { width: PIN.titleWidth, sizes: PIN.titleSizes, maxLines: PIN.titleMaxLines });
  const lineGap = title.size * PIN.lineHeight;
  const firstBaseline = 230 + title.size * 0.74;
  const titleLines = title.lines.map((line, i) => `<text x="${m}" y="${(firstBaseline + i * lineGap).toFixed(1)}">${escapeXml(line)}</text>`).join('');
  const factsBaseline = firstBaseline + (title.lines.length - 1) * lineGap + 70;
  const top = factsBaseline + 60;
  const box = fitBox(parts.page, { x: PIN.page.x, y: top, width: PIN.page.width, height: PIN.page.bottom - top });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <title>${escapeXml(parts.title)}</title>
  <defs><filter id="pin-shadow" x="-10%" y="-10%" width="120%" height="120%"><feDropShadow dx="0" dy="10" stdDeviation="16" flood-color="#000000" flood-opacity="0.14"/></filter></defs>
  <rect width="${width}" height="${height}" fill="${tokens.canvas}"/>
  <g transform="translate(${m} 78) scale(1.75)" color="${tokens.ink}">${parts.mark}</g>
  <text x="${m + 76}" y="120" font-family="Geist" font-weight="600" font-size="34" fill="${tokens.ink}">${escapeXml(parts.siteName)}</text>
  <g font-family="Geist" font-weight="600" font-size="${title.size}" letter-spacing="${-title.size * 0.02}" fill="${tokens.ink}">${titleLines}</g>
  <text x="${m}" y="${factsBaseline.toFixed(1)}" font-family="Geist" font-weight="500" font-size="34" fill="${tokens.body}">${escapeXml(parts.facts)}</text>
  <rect x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}" fill="#ffffff" filter="url(#pin-shadow)"/>
  ${embedSvg(parts.page, box)}
  <rect x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}" fill="none" stroke="${tokens.border}" stroke-width="1"/>
  <text x="${m}" y="${height - 70}" font-family="Geist" font-weight="500" font-size="30" fill="${tokens.mute}">${escapeXml(parts.host)}</text>
</svg>`;
}
