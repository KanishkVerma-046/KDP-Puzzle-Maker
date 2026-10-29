import { COVER, formatPages, type CoverLayout, type Rect } from '@lib/kdp';
import { formatWidth, type Units } from './book';
import { barcodeGuide, formatSize } from './cover';

/*
 * Geometry for the cover diagram: coverSize() drawn to scale, in SVG pixels (y down).
 * Two variants with their own viewBox width, so labels keep a readable size: the page
 * shows `compact` in narrow containers and `full` (adds the panel widths) in wide ones.
 */

export type DiagramVariant = 'compact' | 'full';

export const DIAGRAM_WIDTHS: Record<DiagramVariant, number> = { compact: 320, full: 640 };

interface Spec {
  font: number;
  margin: { top: number; right: number; bottom: number; left: number };
  panelNames: { back: string; front: string };
  noSpineText: string;
  panelWidths: boolean;
}

const SPECS: Record<DiagramVariant, Spec> = {
  compact: {
    font: 12,
    margin: { top: 30, right: 32, bottom: 34, left: 4 },
    panelNames: { back: 'Back', front: 'Front' },
    noSpineText: 'no text',
    panelWidths: false,
  },
  full: {
    font: 13,
    margin: { top: 62, right: 36, bottom: 38, left: 4 },
    panelNames: { back: 'Back cover', front: 'Front cover' },
    noSpineText: 'no spine text',
    panelWidths: true,
  },
};

/** Gap between the drawing and a dimension line, and between a line and its label. */
const DIM_GAP = 14;

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Label {
  x: number;
  /** Baseline. */
  y: number;
  text: string;
  anchor: 'start' | 'middle' | 'end';
  /** Rotated a quarter turn anticlockwise around (x, y), reading upwards. */
  vertical?: boolean;
}

/** A measured line with end ticks and its label. */
export interface Dimension {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  label: Label;
}

export interface CoverDiagram {
  variant: DiagramVariant;
  width: number;
  height: number;
  font: number;
  /** Pixels per inch. */
  scale: number;
  /** The full cover, out to the bleed edge. */
  cover: Box;
  /** The trim area: back, spine and front together. */
  trim: Box;
  back: Box;
  spine: Box;
  front: Box;
  /** x of the two fold lines (the spine edges). */
  folds: [number, number];
  safe: { back: Box; front: Box; spine: Box | null };
  barcode: Box;
  panelLabels: { back: Label; front: Label };
  /** Above the cover, centred on the spine, with a leader line down to it. */
  spineLabel: Label & { leader: { y1: number; y2: number } };
  /** Panel widths (full only), then the full width and height. */
  dimensions: Dimension[];
}

export function coverDiagram(layout: CoverLayout, units: Units, variant: DiagramVariant): CoverDiagram {
  const spec = SPECS[variant];
  const { font, margin } = spec;
  const width = DIAGRAM_WIDTHS[variant];
  const scale = (width - margin.left - margin.right) / layout.width;
  const cover: Box = { x: margin.left, y: margin.top, width: layout.width * scale, height: layout.height * scale };
  const height = margin.top + cover.height + margin.bottom;

  const px = (inches: number) => cover.x + inches * scale;
  const trimTop = cover.y + layout.bleed * scale;
  const trimHeight = (layout.height - 2 * layout.bleed) * scale;
  const panel = (span: { x: number; width: number }): Box => ({
    x: px(span.x),
    y: trimTop,
    width: span.width * scale,
    height: trimHeight,
  });
  // Rects in coverSize() are inches from the bottom-left; SVG y runs down from the top.
  const flip = (rect: Rect): Box => ({
    x: px(rect.x),
    y: cover.y + (layout.height - rect.y - rect.height) * scale,
    width: rect.width * scale,
    height: rect.height * scale,
  });

  const back = panel(layout.back);
  const spine = panel(layout.spine);
  const front = panel(layout.front);
  const trim: Box = { x: back.x, y: trimTop, width: front.x + front.width - back.x, height: trimHeight };
  const middle = (box: Box) => box.x + box.width / 2;
  const nameY = trimTop + trimHeight * 0.3;

  const spineText = formatWidth(layout.spineWidth, units);
  const spineLabelY = variant === 'full' ? cover.y - DIM_GAP - font - 16 : cover.y - 12;

  const dimensions: Dimension[] = [];
  if (spec.panelWidths) {
    const y = cover.y - DIM_GAP;
    for (const box of [back, front]) {
      dimensions.push({
        x1: box.x,
        y1: y,
        x2: box.x + box.width,
        y2: y,
        label: { x: middle(box), y: y - 6, text: formatWidth(box.width / scale, units), anchor: 'middle' },
      });
    }
  }
  const bottom = cover.y + cover.height + DIM_GAP;
  dimensions.push({
    x1: cover.x,
    y1: bottom,
    x2: cover.x + cover.width,
    y2: bottom,
    label: { x: middle(cover), y: bottom + font + 4, text: formatWidth(layout.width, units), anchor: 'middle' },
  });
  const right = cover.x + cover.width + DIM_GAP;
  dimensions.push({
    x1: right,
    y1: cover.y,
    x2: right,
    y2: cover.y + cover.height,
    label: {
      x: right + font + 2,
      y: cover.y + cover.height / 2,
      text: formatWidth(layout.height, units),
      anchor: 'middle',
      vertical: true,
    },
  });

  return {
    variant,
    width,
    height,
    font,
    scale,
    cover,
    trim,
    back,
    spine,
    front,
    folds: [spine.x, spine.x + spine.width],
    safe: {
      back: flip(layout.safeZones.back),
      front: flip(layout.safeZones.front),
      spine: layout.safeZones.spine && flip(layout.safeZones.spine),
    },
    barcode: flip(barcodeGuide(layout)),
    panelLabels: {
      back: { x: middle(back), y: nameY, text: spec.panelNames.back, anchor: 'middle' },
      front: { x: middle(front), y: nameY, text: spec.panelNames.front, anchor: 'middle' },
    },
    spineLabel: {
      x: middle(spine),
      y: spineLabelY,
      text: layout.spineText.allowed ? `Spine ${spineText}` : `Spine ${spineText}, ${spec.noSpineText}`,
      anchor: 'middle',
      leader: { y1: spineLabelY + 4, y2: cover.y },
    },
    dimensions,
  };
}

/** The diagram in words, for its <desc>: every number it shows. */
export function coverDiagramDescription(layout: CoverLayout, units: Units): string {
  const w = (inches: number) => formatWidth(inches, units);
  const trimHeight = layout.height - 2 * layout.bleed;
  const spineText = layout.safeZones.spine
    ? `the spine text area is ${w(layout.safeZones.spine.width)} wide`
    : `there is no spine text below ${formatPages(layout.spineText.minPages)}`;
  return (
    `Full cover ${formatSize(layout.width, layout.height, units)}, with ${w(layout.bleed)} of bleed on every outside edge. ` +
    `Left to right: back cover ${w(layout.back.width)}, spine ${w(layout.spineWidth)}, front cover ${w(layout.front.width)}, ` +
    `each ${w(trimHeight)} tall. Dashed safe zones sit ${w(COVER.textSafeInset)} inside the trim and fold lines; ` +
    `${spineText}. The barcode box, ${formatSize(layout.barcode.width, layout.barcode.height, units)}, sits in the lower right of the back cover.`
  );
}
