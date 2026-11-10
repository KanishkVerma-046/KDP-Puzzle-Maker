import type { Box, CoverTemplate, TemplateArea, TemplateLabel } from './template';

/*
 * The cover template as a list of drawing operations: one list, three writers (PDF, PNG
 * through canvas, SVG), so every format shows the same thing. Templates are design
 * guides, deleted before export, so they use colour (KDP interiors stay grayscale: see
 * the PDF writer's 'template' mode). Coordinates in inches, y down; widths in points.
 */

export interface TemplateColor {
  /** "#e5484d", for SVG and canvas. */
  readonly hex: string;
  /** 0–1 channels, for the PDF. */
  readonly rgb: readonly [number, number, number];
}

const color = (hex: string): TemplateColor => ({
  hex,
  rgb: [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as unknown as [number, number, number],
});

/** One distinct colour per area; text is near-black. Each area is also named on the template, never shown by colour alone. */
export const TEMPLATE_COLORS: Record<TemplateArea | 'text', TemplateColor> = {
  bleed: color('#e5484d'),
  trim: color('#0b6bde'),
  fold: color('#8e4ec6'),
  safe: color('#1d9a54'),
  spine: color('#8e4ec6'),
  barcode: color('#e09a00'),
  text: color('#171717'),
};

export interface Fill {
  readonly color: TemplateColor;
  /** 0–1. */
  readonly opacity: number;
}

export interface Line {
  readonly color: TemplateColor;
  /** Points. */
  readonly width: number;
  /** Dash and gap lengths in points; solid when absent. */
  readonly dash?: readonly [number, number];
}

export type TemplateOp =
  | { readonly kind: 'rect'; readonly box: Box; readonly fill?: Fill; readonly stroke?: Line }
  | { readonly kind: 'line'; readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number; readonly stroke: Line }
  | { readonly kind: 'text'; readonly label: TemplateLabel; readonly color: TemplateColor };

const LINE_PT = 1;
const DASH: readonly [number, number] = [4, 3];

export const TEMPLATE_STYLES = {
  bleed: { color: TEMPLATE_COLORS.bleed, opacity: 0.28 },
  spine: { color: TEMPLATE_COLORS.spine, opacity: 0.14 },
  barcode: { color: TEMPLATE_COLORS.barcode, opacity: 0.4 },
  barcodeLine: { color: TEMPLATE_COLORS.barcode, width: LINE_PT },
  trim: { color: TEMPLATE_COLORS.trim, width: LINE_PT },
  fold: { color: TEMPLATE_COLORS.fold, width: LINE_PT, dash: DASH },
  safe: { color: TEMPLATE_COLORS.safe, width: LINE_PT, dash: DASH },
} as const satisfies Record<string, Fill | Line>;

/** A legend swatch drawn the way its area is. */
function swatch(area: TemplateArea, box: Box): TemplateOp[] {
  const s = TEMPLATE_STYLES;
  switch (area) {
    case 'bleed':
      return [{ kind: 'rect', box, fill: s.bleed }];
    case 'trim':
      return [{ kind: 'rect', box, stroke: s.trim }];
    case 'fold': {
      const x = box.x + box.width / 2;
      return [{ kind: 'line', x1: x, y1: box.y, x2: x, y2: box.y + box.height, stroke: s.fold }];
    }
    case 'safe':
      return [{ kind: 'rect', box, stroke: s.safe }];
    case 'spine':
      return [{ kind: 'rect', box, fill: s.spine }];
    case 'barcode':
      return [{ kind: 'rect', box, fill: s.barcode, stroke: s.barcodeLine }];
  }
}

/** Everything a template draws, back to front. */
export function templateDrawing(t: CoverTemplate): TemplateOp[] {
  const s = TEMPLATE_STYLES;
  const ops: TemplateOp[] = [
    ...t.bleedArea.map((box): TemplateOp => ({ kind: 'rect', box, fill: s.bleed })),
    { kind: 'rect', box: t.panels.spine, fill: s.spine },
    { kind: 'rect', box: t.barcode, fill: s.barcode, stroke: s.barcodeLine },
    { kind: 'rect', box: t.safeZones.back, stroke: s.safe },
    { kind: 'rect', box: t.safeZones.front, stroke: s.safe },
  ];
  if (t.spineText.area) ops.push({ kind: 'rect', box: t.spineText.area, stroke: s.safe });
  ops.push({ kind: 'rect', box: t.trimBox, stroke: s.trim });
  for (const x of t.folds) ops.push({ kind: 'line', x1: x, y1: 0, x2: x, y2: t.height, stroke: s.fold });
  for (const entry of t.legend) ops.push(...swatch(entry.area, entry.swatch));
  for (const label of t.labels) ops.push({ kind: 'text', label, color: TEMPLATE_COLORS.text });
  return ops;
}
