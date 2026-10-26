import { formatWidth, type Units } from './book';
import { formatSize } from './cover';
import type { Box, Dimension, Label } from './cover-diagram';
import { chosenMargins, type LiveArea, type MarginResult } from './margins';

/*
 * Geometry for the spread diagram: a left-hand (even) and a right-hand (odd) page side
 * by side, meeting at the fold, drawn to scale from the result's contentBox() values,
 * in SVG pixels (y down). Two variants with their own viewBox width, as on the cover
 * diagram, so labels keep a readable size: `compact` in narrow containers, `full` wider.
 */

export type SpreadVariant = 'compact' | 'full';

export const SPREAD_WIDTHS: Record<SpreadVariant, number> = { compact: 320, full: 640 };

interface Spec {
  font: number;
  margin: { top: number; right: number; bottom: number; left: number };
  pageNames: { left: string; right: string };
  /** Live area size inside each page (full only). */
  liveSize: boolean;
  /** Tallest the spread may be, in pixels, so a square or tall trim doesn't fill the screen. */
  maxHeight: number;
}

const SPECS: Record<SpreadVariant, Spec> = {
  compact: {
    font: 12,
    margin: { top: 24, right: 4, bottom: 52, left: 4 },
    pageNames: { left: 'Left (even)', right: 'Right (odd)' },
    liveSize: false,
    maxHeight: 240,
  },
  full: {
    font: 13,
    margin: { top: 28, right: 4, bottom: 56, left: 4 },
    pageNames: { left: 'Left-hand page (even)', right: 'Right-hand page (odd)' },
    liveSize: true,
    maxHeight: 360,
  },
};

/** Gap between the drawing and a dimension line, and between a line and its label. */
const DIM_GAP = 14;

export interface SpreadPage {
  /** The whole PDF page, bleed included. */
  page: Box;
  /** The trimmed page. */
  trim: Box;
  live: Box;
  /** The inside margin, between the fold and the live area. */
  gutter: Box;
  name: Label;
  /** "Live area" and its size, centred in the live area. */
  liveLabels: Label[];
}

export interface SpreadDiagram {
  variant: SpreadVariant;
  width: number;
  height: number;
  font: number;
  /** Pixels per inch. */
  scale: number;
  left: SpreadPage;
  right: SpreadPage;
  /** x of the fold, where the two pages meet. */
  fold: number;
  /** The whole spread out to the bleed edges, and the bleed strips when bleed is on. */
  spread: Box;
  bleed: Box[];
  /** Outside margin on the left page, the two gutters across the fold, outside margin on the right page. */
  dimensions: Dimension[];
}

export function spreadDiagram(result: MarginResult, units: Units, variant: SpreadVariant): SpreadDiagram {
  const spec = SPECS[variant];
  const { font, margin } = spec;
  const width = SPREAD_WIDTHS[variant];
  const { pageSize, trim } = result;
  // Bleed adds one width to the outside edge, so the width difference is the bleed.
  const bleed = pageSize.width - trim.width;
  const spreadWidth = 2 * pageSize.width;
  const scale = Math.min((width - margin.left - margin.right) / spreadWidth, spec.maxHeight / pageSize.height);
  const drawn = { width: spreadWidth * scale, height: pageSize.height * scale };
  const x0 = margin.left + (width - margin.left - margin.right - drawn.width) / 2;
  const y0 = margin.top;
  const height = margin.top + drawn.height + margin.bottom;
  const fold = x0 + pageSize.width * scale;
  const m = chosenMargins(result);

  /** A rectangle in page inches (from the PDF page's bottom-left) to SVG pixels. */
  const place = (originX: number, rect: LiveArea): Box => ({
    x: originX + rect.x * scale,
    y: y0 + (pageSize.height - rect.y - rect.height) * scale,
    width: rect.width * scale,
    height: rect.height * scale,
  });
  const page = (originX: number): Box => ({ x: originX, y: y0, width: pageSize.width * scale, height: drawn.height });
  const trimTop = y0 + bleed * scale;
  const trimBox = (x: number): Box => ({ x, y: trimTop, width: trim.width * scale, height: trim.height * scale });

  const liveLabels = (live: Box): Label[] => {
    const cx = live.x + live.width / 2;
    const cy = live.y + live.height / 2;
    if (!spec.liveSize) return [{ x: cx, y: cy + font / 3, text: 'Live area', anchor: 'middle' }];
    const size = formatSize(result.live.right.width, result.live.right.height, units);
    return [
      { x: cx, y: cy - 4, text: 'Live area', anchor: 'middle' },
      { x: cx, y: cy + font + 2, text: size, anchor: 'middle' },
    ];
  };
  const nameY = y0 - 10;

  // Left-hand page: bleed (if any) on its left, the fold on its right.
  const leftLive = place(x0, result.live.left);
  const leftTrim = trimBox(x0 + bleed * scale);
  const left: SpreadPage = {
    page: page(x0),
    trim: leftTrim,
    live: leftLive,
    gutter: { x: leftLive.x + leftLive.width, y: leftTrim.y, width: fold - leftLive.x - leftLive.width, height: leftTrim.height },
    name: { x: leftTrim.x + leftTrim.width / 2, y: nameY, text: spec.pageNames.left, anchor: 'middle' },
    liveLabels: liveLabels(leftLive),
  };
  // Right-hand page: the fold on its left, bleed (if any) on its right.
  const rightLive = place(fold, result.live.right);
  const rightTrim = trimBox(fold);
  const right: SpreadPage = {
    page: page(fold),
    trim: rightTrim,
    live: rightLive,
    gutter: { x: fold, y: rightTrim.y, width: rightLive.x - fold, height: rightTrim.height },
    name: { x: rightTrim.x + rightTrim.width / 2, y: nameY, text: spec.pageNames.right, anchor: 'middle' },
    liveLabels: liveLabels(rightLive),
  };

  const spread: Box = { x: x0, y: y0, width: drawn.width, height: drawn.height };
  const bleedStrips: Box[] = [];
  if (bleed > 0) {
    const b = bleed * scale;
    bleedStrips.push(
      { x: x0, y: y0, width: b, height: drawn.height },
      { x: x0 + drawn.width - b, y: y0, width: b, height: drawn.height },
      { x: x0 + b, y: y0, width: drawn.width - 2 * b, height: b },
      { x: x0 + b, y: y0 + drawn.height - b, width: drawn.width - 2 * b, height: b },
    );
  }

  const w = (inches: number) => formatWidth(inches, units);
  const y = y0 + drawn.height + DIM_GAP;
  const labelY = y + font + 4;
  const dimensions: Dimension[] = [
    {
      x1: left.page.x,
      y1: y,
      x2: leftLive.x,
      y2: y,
      label: { x: left.page.x, y: labelY, text: `Outside ${w(m.outside)}`, anchor: 'start' },
    },
    {
      x1: leftLive.x + leftLive.width,
      y1: y,
      x2: rightLive.x,
      y2: y,
      label: { x: fold, y: labelY + font + 4, text: `Gutter ${w(m.inside)} each side`, anchor: 'middle' },
    },
    {
      x1: rightLive.x + rightLive.width,
      y1: y,
      x2: right.page.x + right.page.width,
      y2: y,
      label: { x: right.page.x + right.page.width, y: labelY, text: `Outside ${w(m.outside)}`, anchor: 'end' },
    },
  ];

  return { variant, width, height, font, scale, left, right, fold, spread, bleed: bleedStrips, dimensions };
}

/** The diagram in words, for its <desc>: every number it shows, and the margins it draws. */
export function spreadDiagramDescription(result: MarginResult, units: Units): string {
  const w = (inches: number) => formatWidth(inches, units);
  const m = chosenMargins(result);
  const { right } = result.live;
  const bleed = result.bleed
    ? `Bleed adds ${w(result.pageSize.width - result.trim.width)} on the top, bottom and outside edge of each page. `
    : '';
  return (
    `Two facing pages of ${result.trim.label}: a left-hand (even) page and a right-hand (odd) page meeting at the fold. ` +
    bleed +
    `Each page has a ${w(m.inside)} gutter on the edge at the fold and ${w(m.outside)} margins on the outside, top and bottom, ` +
    `leaving a live area of ${formatSize(right.width, right.height, units)}. The gutters mirror each other across the fold.`
  );
}
