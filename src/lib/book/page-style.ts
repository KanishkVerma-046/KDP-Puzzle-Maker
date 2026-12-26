import { fontMetrics, type PdfFontId } from '@lib/pdf/fonts';
import { SHADES } from '@lib/pdf/guards';
import type { Box, DrawSurface, PathCommand, Point } from '@lib/pdf/surface';
import { measureText } from '@lib/pdf/text';

/*
 * The book-wide page styles (R13): a border and a matching mark beside headings. Both are
 * extra lines and shapes only: the layout, the fit checks and the puzzles never see them.
 * The border lives in the room the recommended margins leave between the content box and
 * KDP's minimum margins (MARGIN_ALLOWANCES), so it takes nothing from the page; with
 * minimum margins there is no room and the layout refuses the style. Heading marks sit
 * beside a one-line heading and are left out when the width has no room for them.
 */

export const PAGE_STYLES = ['line', 'double', 'corners', 'rounded'] as const;
export type PageStyle = (typeof PAGE_STYLES)[number];

/** A border's lines stay at least this far outside the content box, in points. */
export const BORDER_CLEARANCE = 4;
/** And reach at most this far outside it: under the smallest allowance (0.125 in = 9 pt). */
export const BORDER_REACH = 8.25;

const grow = (b: Box, by: number): Box => ({ x: b.x - by, y: b.y - by, width: b.width + 2 * by, height: b.height + 2 * by });

/** The corner arc as a cubic: the control points this fraction of the radius from the ends. */
const ARC = 0.5523;

function roundedRect({ x, y, width, height }: Box, r: number): PathCommand[] {
  const x1 = x + width;
  const y1 = y + height;
  const k = r * (1 - ARC);
  return [
    { op: 'M', x: x + r, y },
    { op: 'L', x: x1 - r, y },
    { op: 'C', x1: x1 - k, y1: y, x2: x1, y2: y + k, x: x1, y: y + r },
    { op: 'L', x: x1, y: y1 - r },
    { op: 'C', x1, y1: y1 - k, x2: x1 - k, y2: y1, x: x1 - r, y: y1 },
    { op: 'L', x: x + r, y: y1 },
    { op: 'C', x1: x + k, y1, x2: x, y2: y1 - k, x, y: y1 - r },
    { op: 'L', x, y: y + r },
    { op: 'C', x1: x, y1: y + k, x2: x + k, y2: y, x: x + r, y },
    { op: 'Z' },
  ];
}

const CORNER_ARM = 36;

/** The border around a page's content box. */
export function drawBorder(page: DrawSurface, style: PageStyle, content: Box): void {
  switch (style) {
    case 'line':
      page.rect(grow(content, 6.5), { stroke: { width: 1.25 } });
      return;
    case 'double':
      page.rect(grow(content, 7.5), { stroke: { width: 1.5 } });
      page.rect(grow(content, 4.5), { stroke: { width: 0.75 } });
      return;
    case 'corners': {
      const { x, y, width, height } = grow(content, 7);
      for (const [cx, dx] of [[x, 1], [x + width, -1]] as const) {
        for (const [cy, dy] of [[y, 1], [y + height, -1]] as const) {
          page.path(
            [
              { op: 'M', x: cx + dx * CORNER_ARM, y: cy },
              { op: 'L', x: cx, y: cy },
              { op: 'L', x: cx, y: cy + dy * CORNER_ARM },
            ],
            { stroke: { width: 2.25 } },
            { join: 'miter' },
          );
        }
      }
      return;
    }
    case 'rounded':
      page.path(roundedRect(grow(content, 7), 12), { stroke: { width: 1.5, shade: SHADES.dark } });
  }
}

/** A heading as the page draws it: its text, font, size and baseline's left end. */
export interface MarkedHeading {
  text: string;
  font: PdfFontId;
  size: number;
  x: number;
  baseline: number;
}

/** How wide one heading mark is, as a multiple of the heading's size. */
const MARK_WIDTH: Record<PageStyle, number> = { line: 1.5, double: 1.5, corners: 0.44, rounded: 0.32 };
/** Between the heading and its mark, as a multiple of the size. */
const MARK_GAP = 0.5;

/** A mark from `from` rightwards, centred on height `y`. */
function mark(page: DrawSurface, style: PageStyle, from: number, y: number, size: number): void {
  const width = MARK_WIDTH[style] * size;
  const rule = (dy: number, weight: number) => page.line({ x: from, y: y + dy }, { x: from + width, y: y + dy }, { width: weight });
  switch (style) {
    case 'line':
      rule(0, 1.25);
      return;
    case 'double':
      rule(1.5, 0.75);
      rule(-1.5, 0.75);
      return;
    case 'corners': {
      const r = width / 2;
      const points: Point[] = [{ x: from, y }, { x: from + r, y: y + r }, { x: from + width, y }, { x: from + r, y: y - r }];
      page.path([{ op: 'M', ...points[0]! }, ...points.slice(1).map((p) => ({ op: 'L' as const, ...p })), { op: 'Z' }], { fill: SHADES.black });
      return;
    }
    case 'rounded': {
      const r = width / 2;
      page.path(roundedRect({ x: from, y: y - r, width, height: width }, r), { fill: SHADES.dark });
    }
  }
}

/** The marks either side of a heading, when `area` is wide enough for both. */
export function drawHeadingMarks(page: DrawSurface, style: PageStyle, heading: MarkedHeading, area: Box): void {
  const { size } = heading;
  const metrics = fontMetrics(heading.font);
  const width = measureText(metrics, heading.text, size);
  const reach = (MARK_GAP + MARK_WIDTH[style]) * size;
  const left = heading.x - reach;
  const right = heading.x + width + reach;
  if (left < area.x || right > area.x + area.width) return;
  const y = heading.baseline + (metrics.capHeight * size) / 2;
  mark(page, style, left, y, size);
  mark(page, style, heading.x + width + MARK_GAP * size, y, size);
}
