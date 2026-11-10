import type { DisplayList } from './display-list';
import type { PdfFontId } from './fonts';
import { SHADES, type Shade } from './guards';
import type { ElementRole, LineCap, PathCommand } from './surface';

/*
 * The SVG writer (T24): a page display list as SVG shapes, in points with y down (SVG's
 * way), one shape per drawing call in the PDF's order, so the preview paints what the PDF
 * paints, in the same order. Interior pages only (grey shades, no colour): a list with
 * colour is refused. The component draws the shapes (paper inks, preview fonts).
 */

export interface SvgStroke {
  width: number;
  shade: Shade;
  cap: LineCap;
  join: 'round' | 'miter';
  /** SVG stroke-dasharray, when dashed. */
  dash?: string;
}

export type SvgShape =
  | { kind: 'path'; d: string; fill: Shade | null; stroke: SvgStroke | null; role?: ElementRole }
  | {
      kind: 'text';
      text: string;
      /** Left end of the baseline, y down. */
      x: number;
      y: number;
      font: PdfFontId;
      size: number;
      shade: Shade;
      /** Turned a quarter clockwise around (x, y) (a spine title; interiors never). */
      turned?: true;
      role?: ElementRole;
    };

export interface SvgPage {
  width: number;
  height: number;
  shapes: SvgShape[];
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/** PDF path commands (y up) as an SVG path (y down on a page `height` tall). */
export function svgPathData(commands: readonly PathCommand[], height: number): string {
  const y = (v: number) => round(height - v);
  return commands
    .map((c) => {
      if (c.op === 'M' || c.op === 'L') return `${c.op}${round(c.x)} ${y(c.y)}`;
      if (c.op === 'C') return `C${round(c.x1)} ${y(c.y1)} ${round(c.x2)} ${y(c.y2)} ${round(c.x)} ${y(c.y)}`;
      return 'Z';
    })
    .join('');
}

/** The page's display list as SVG shapes. Throws on colour: interiors are grey. */
export function svgPage(list: DisplayList): SvgPage {
  const height = list.height;
  const shapes = list.ops.map((o): SvgShape => {
    if (o.op === 'path') {
      const { stroke, fill, ...other } = o.style;
      if (Object.keys(other).length > 0 || stroke?.color) throw new Error('The SVG writer draws interior pages: grey shades only, no colour.');
      const { cap = 'butt', join = 'round', role } = o.options ?? {};
      return {
        kind: 'path',
        d: svgPathData(o.commands, height),
        fill: fill ?? null,
        stroke: stroke
          ? { width: stroke.width, shade: stroke.shade ?? SHADES.black, cap, join, ...(stroke.dash && { dash: stroke.dash.join(' ') }) }
          : null,
        ...(role && { role }),
      };
    }
    const { x, y, font, size, shade = SHADES.black, color, turn, role } = o.options;
    if (color) throw new Error('The SVG writer draws interior pages: grey shades only, no colour.');
    return {
      kind: 'text',
      text: o.text,
      x: round(x),
      y: round(height - y),
      font,
      size,
      shade,
      ...(turn === 'clockwise' && { turned: true as const }),
      ...(role && { role }),
    };
  });
  return { width: list.width, height, shapes };
}
