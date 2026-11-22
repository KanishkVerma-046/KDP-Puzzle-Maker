import {
  COVER,
  coverPixels,
  coverSize,
  formatDimensions,
  formatPages,
  inkPaperPhrase,
  inToMm,
  NBSP,
  COVER_INCH_DECIMALS,
  roundForDisplay,
  withUnit,
  type CoverLayout,
  type InkPaperId,
  type TrimSize,
} from '@lib/kdp';
import { fontMetrics, type PdfFontId } from '@lib/pdf/fonts';
import { measureText } from '@lib/pdf/text';

/*
 * KDP paperback cover template: everything a guide layer draws, from coverSize(). Pure
 * geometry in inches, origin at the top-left of the full cover with y running down (the
 * way SVG, canvas and design apps measure); the PDF writer flips it. Labels carry their
 * text, size and position, measured with the PDF font metrics, so every format (PDF,
 * PNG, SVG) draws the same template. Paperback only: hardcover covers have their own
 * sizes and wrap, and aren't made here.
 */

/** A rectangle in inches, from the top-left of the full cover, y down. */
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Text weights the template uses, as CSS weights; each maps to one embedded PDF font. */
export type LabelWeight = 400 | 500 | 600;

export const TEMPLATE_FONTS: Record<LabelWeight, PdfFontId> = {
  400: 'geist-regular',
  500: 'geist-medium',
  600: 'geist-semibold',
};

/** The areas a template shows; each has its own colour and a legend entry. */
export type TemplateArea = 'bleed' | 'trim' | 'fold' | 'safe' | 'spine' | 'barcode';

/** Where a label must stay: inside that box (tests check every label). */
export type LabelRegion = 'back' | 'front' | 'spine' | 'barcode';

export interface TemplateLabel {
  /** One line; values and units are joined by no-break spaces (drawn as spaces). */
  readonly text: string;
  /** Left end of the baseline ('start'), or its middle ('middle'), in inches. */
  readonly x: number;
  readonly y: number;
  /** Points. */
  readonly size: number;
  readonly weight: LabelWeight;
  readonly anchor: 'start' | 'middle';
  /** Turned a quarter turn clockwise around (x, y): reads top to bottom, like a spine title. */
  readonly vertical?: boolean;
  readonly region: LabelRegion;
}

export interface LegendEntry {
  readonly area: TemplateArea;
  /** The swatch drawn beside the entry's text. */
  readonly swatch: Box;
}

export interface CoverTemplate {
  readonly binding: 'paperback';
  readonly trim: TrimSize;
  readonly paper: InkPaperId;
  /** The even page count the cover is sized for. */
  readonly pageCount: number;
  /** coverSize() for the book, unchanged. */
  readonly layout: CoverLayout;
  /** Full cover with bleed, inches. */
  readonly width: number;
  readonly height: number;
  /** Full cover at 300 DPI, each side rounded up to whole pixels. */
  readonly pixels: { readonly width: number; readonly height: number; readonly dpi: number };
  readonly bleed: number;
  /** The whole file, out to the bleed edge. */
  readonly cover: Box;
  /** The trimmed cover (back, spine and front together): its outline is the trim line. */
  readonly trimBox: Box;
  /** The bleed: four bands between the trim line and the file's edge (top, bottom, left, right). */
  readonly bleedArea: readonly Box[];
  /** x of the two fold lines (the spine's edges), drawn from the top to the bottom edge. */
  readonly folds: readonly [number, number];
  /** Trim panels (no bleed). */
  readonly panels: { readonly back: Box; readonly spine: Box; readonly front: Box };
  /** Keep text and key art inside these: 0.125 in inside every trim and fold line. */
  readonly safeZones: { readonly back: Box; readonly front: Box };
  /** Spine text: allowed from 79 pages, inside `area` (0.0625 in clear of each fold); `area` null otherwise. */
  readonly spineText: { readonly allowed: boolean; readonly minPages: number; readonly clearance: number; readonly area: Box | null };
  /**
   * Where KDP prints its barcode box (2 × 1.2 in, lower right of the back cover) unless you
   * add your own. KDP gives the size and corner, not the offset: placed at the corner of the
   * back safe zone, so it is approximate.
   */
  readonly barcode: Box;
  readonly legend: readonly LegendEntry[];
  readonly labels: readonly TemplateLabel[];
}

/** The note every template prints in a corner (the back cover's lower left). */
export const GUIDE_NOTE = 'Guide only: hide or delete this layer before exporting your cover.';

/** Text sizes in points. */
const SIZES = { title: 15, dimension: 10, body: 9, note: 8, legendTitle: 10 } as const;
/** Gap between a safe zone's edge and the text inside it. */
const PAD = 0.1;
const LINE = 1.35;
const SWATCH = { width: 0.26, height: 0.16, gap: 0.12 } as const;
const pt = (points: number) => points / 72;

const inch = (value: number) => String(roundForDisplay(value, COVER_INCH_DECIMALS));
const mm = (value: number) => String(roundForDisplay(inToMm(value), 2));
/** "0.2702 in (6.86 mm)". */
export const lengthLabel = (inches: number): string => `${withUnit(inch(inches), 'in')} (${withUnit(mm(inches), 'mm')})`;
/** "6 × 9 in (152.4 × 228.6 mm)". */
export const sizeLabel = (width: number, height: number): string =>
  `${formatDimensions(inch(width), inch(height), 'in')} (${formatDimensions(mm(width), mm(height), 'mm')})`;

/** Text as drawn: no-break spaces become plain spaces (they only keep values with their units while wrapping). */
export const drawnText = (text: string): string => text.replaceAll(NBSP, ' ');

/** Width of a label's text in inches. */
export function labelWidth(text: string, size: number, weight: LabelWeight): number {
  return pt(measureText(fontMetrics(TEMPLATE_FONTS[weight]), drawnText(text), size));
}

/** The box a label's ink can reach, in inches (ascent to descent, along its direction). */
export function labelBox(label: TemplateLabel): Box {
  const font = fontMetrics(TEMPLATE_FONTS[label.weight]);
  const length = labelWidth(label.text, label.size, label.weight);
  const start = label.anchor === 'middle' ? -length / 2 : 0;
  const up = pt(font.ascent * label.size);
  const down = pt(-font.descent * label.size);
  if (label.vertical) {
    // Quarter turn clockwise: the text runs down from y, its tops face right (+x).
    return { x: label.x - down, y: label.y + start, width: up + down, height: length };
  }
  return { x: label.x + start, y: label.y - up, width: length, height: up + down };
}

/** Breaks text at plain spaces (never at a no-break space) into lines no wider than `width`. */
export function wrapLabel(text: string, size: number, weight: LabelWeight, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ').filter(Boolean)) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && labelWidth(candidate, size, weight) > width) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

interface Run {
  text: string;
  size: number;
  weight: LabelWeight;
  /** Space before this run, in inches. */
  before?: number;
}

/** Lays runs out top-down from `top`, each wrapped to `width`; returns the labels and the bottom of the last line. */
function flow(runs: readonly Run[], x: number, top: number, width: number, region: LabelRegion): { labels: TemplateLabel[]; bottom: number } {
  const labels: TemplateLabel[] = [];
  let y = top;
  for (const run of runs) {
    y += run.before ?? 0;
    for (const text of wrapLabel(run.text, run.size, run.weight, width)) {
      labels.push({ text, x, y: y + pt(run.size), size: run.size, weight: run.weight, anchor: 'start', region });
      y += pt(run.size * LINE);
    }
  }
  return { labels, bottom: y };
}

/** Converts coverSize()'s rectangles (from the bottom-left) to boxes from the top-left. */
const fromBottom = (layout: CoverLayout, rect: { x: number; y: number; width: number; height: number }): Box => ({
  x: rect.x,
  y: layout.height - rect.y - rect.height,
  width: rect.width,
  height: rect.height,
});

/** Legend text for each area, in the order the legend lists them. */
function legendTexts(layout: CoverLayout): Record<TemplateArea, string> {
  return {
    bleed: `Bleed, ${lengthLabel(layout.bleed)}: trimmed off. Extend your background to the outer edge.`,
    trim: 'Trim line: where the printed cover is cut.',
    fold: `Fold lines: the spine’s edges. They can shift ${lengthLabel(layout.foldVariance)} either way.`,
    safe: `Safe zone: keep text and key art inside, ${lengthLabel(COVER.textSafeInset)} from the trim and fold lines.`,
    spine: layout.spineText.allowed
      ? `Spine, ${lengthLabel(layout.spineWidth)}: spine text stays inside its safe zone, ${lengthLabel(layout.spineText.clearance)} from each fold.`
      : `Spine, ${lengthLabel(layout.spineWidth)}: no spine text below ${formatPages(layout.spineText.minPages)}.`,
    barcode: `Barcode area, ${sizeLabel(layout.barcode.width, layout.barcode.height)}: KDP prints its barcode here unless you add your own. Keep it clear; the position is approximate.`,
  };
}

export const LEGEND_ORDER: readonly TemplateArea[] = ['bleed', 'trim', 'fold', 'safe', 'spine', 'barcode'];

/**
 * Everything to draw for a paperback cover template, from coverSize(). Throws for a page
 * count outside KDP's limits (via coverSize()).
 */
export function coverTemplate({ trim, pageCount, paper }: { trim: TrimSize; pageCount: number; paper: InkPaperId }): CoverTemplate {
  const layout = coverSize({ trim, pageCount, paper });
  const { width, height, bleed } = layout;
  const cover: Box = { x: 0, y: 0, width, height };
  const trimBox: Box = { x: bleed, y: bleed, width: width - 2 * bleed, height: height - 2 * bleed };
  const bleedArea: Box[] = [
    { x: 0, y: 0, width, height: bleed },
    { x: 0, y: height - bleed, width, height: bleed },
    { x: 0, y: bleed, width: bleed, height: height - 2 * bleed },
    { x: width - bleed, y: bleed, width: bleed, height: height - 2 * bleed },
  ];
  const panel = (span: { x: number; width: number }): Box => ({ x: span.x, y: bleed, width: span.width, height: trim.height });
  const panels = { back: panel(layout.back), spine: panel(layout.spine), front: panel(layout.front) };
  const safeZones = { back: fromBottom(layout, layout.safeZones.back), front: fromBottom(layout, layout.safeZones.front) };
  const spineArea = layout.safeZones.spine && fromBottom(layout, layout.safeZones.spine);
  const back = safeZones.back;
  const barcode: Box = {
    x: back.x + back.width - layout.barcode.width,
    y: back.y + back.height - layout.barcode.height,
    width: layout.barcode.width,
    height: layout.barcode.height,
  };

  const labels: TemplateLabel[] = [];

  // Back cover: its name and size, then the cover's numbers.
  const backText = flow(
    [
      { text: 'Back cover', size: SIZES.title, weight: 600 },
      { text: sizeLabel(trim.width, trim.height), size: SIZES.dimension, weight: 400 },
      { text: `Full cover, bleed included: ${sizeLabel(width, height)}`, size: SIZES.body, weight: 500, before: pt(8) },
      {
        text: `${formatDimensions(coverPixels(width), coverPixels(height), 'px')} at ${withUnit(COVER.minImageDpi, 'DPI')}`,
        size: SIZES.body,
        weight: 400,
      },
      { text: `${formatPages(layout.pageCount)}, ${trim.label}, ${inkPaperPhrase(paper)}`, size: SIZES.body, weight: 400 },
      {
        text: layout.spineText.allowed
          ? `Spine ${lengthLabel(layout.spineWidth)}: spine text allowed`
          : `Spine ${lengthLabel(layout.spineWidth)}: no spine text below ${formatPages(layout.spineText.minPages)}`,
        size: SIZES.body,
        weight: 400,
      },
      { text: 'Paperback cover only: hardcover covers have other sizes.', size: SIZES.body, weight: 400 },
    ],
    back.x + PAD,
    back.y + PAD,
    back.width - 2 * PAD,
    'back',
  );
  labels.push(...backText.labels);

  // The guide note: the back cover's lower-left corner, beside the barcode area.
  const noteWidth = barcode.x - back.x - 2 * PAD;
  const noteLines = wrapLabel(GUIDE_NOTE, SIZES.note, 500, noteWidth);
  const noteStep = pt(SIZES.note * LINE);
  const lastBaseline = back.y + back.height - PAD - pt(-fontMetrics(TEMPLATE_FONTS[500]).descent * SIZES.note);
  noteLines.forEach((text, i) => {
    labels.push({
      text,
      x: back.x + PAD,
      y: lastBaseline - (noteLines.length - 1 - i) * noteStep,
      size: SIZES.note,
      weight: 500,
      anchor: 'start',
      region: 'back',
    });
  });

  // Barcode area: its name and size, centred in the box.
  const barcodeRuns: { text: string; size: number; weight: LabelWeight }[] = [
    { text: 'Barcode area', size: SIZES.body, weight: 600 },
    { text: sizeLabel(layout.barcode.width, layout.barcode.height), size: SIZES.note, weight: 400 },
    { text: 'Approximate position', size: SIZES.note, weight: 400 },
  ];
  const barcodeLines = barcodeRuns.flatMap((run) =>
    wrapLabel(run.text, run.size, run.weight, barcode.width - 2 * PAD).map((text) => ({ ...run, text })),
  );
  const barcodeHeight = barcodeLines.reduce((sum, l) => sum + pt(l.size * LINE), 0);
  let by = barcode.y + (barcode.height - barcodeHeight) / 2;
  for (const line of barcodeLines) {
    labels.push({ ...line, x: barcode.x + barcode.width / 2, y: by + pt(line.size), anchor: 'middle', region: 'barcode' });
    by += pt(line.size * LINE);
  }

  // Front cover: its name and size, then the legend.
  const front = safeZones.front;
  const frontText = flow(
    [
      { text: 'Front cover', size: SIZES.title, weight: 600 },
      { text: sizeLabel(trim.width, trim.height), size: SIZES.dimension, weight: 400 },
      { text: 'What the colours mean', size: SIZES.legendTitle, weight: 600, before: pt(10) },
    ],
    front.x + PAD,
    front.y + PAD,
    front.width - 2 * PAD,
    'front',
  );
  labels.push(...frontText.labels);
  const texts = legendTexts(layout);
  const legend: LegendEntry[] = [];
  let ly = frontText.bottom + pt(4);
  const textX = front.x + PAD + SWATCH.width + SWATCH.gap;
  for (const area of LEGEND_ORDER) {
    const entry = flow([{ text: texts[area], size: SIZES.body, weight: 400 }], textX, ly, front.x + front.width - PAD - textX, 'front');
    legend.push({ area, swatch: { x: front.x + PAD, y: ly + pt(SIZES.body) - SWATCH.height + pt(1), width: SWATCH.width, height: SWATCH.height } });
    labels.push(...entry.labels);
    ly = entry.bottom + pt(5);
  }

  // Spine: its width, turned to read top to bottom, when the spine is wide enough.
  const spineLabel = layout.spineText.allowed ? `Spine ${lengthLabel(layout.spineWidth)}` : `Spine ${lengthLabel(layout.spineWidth)}, no text`;
  const room = panels.spine.height - 2 * COVER.textSafeInset;
  for (const size of [SIZES.body, 8, 7]) {
    const font = fontMetrics(TEMPLATE_FONTS[500]);
    const thickness = pt((font.ascent - font.descent) * size);
    if (thickness > panels.spine.width - 0.02 || labelWidth(spineLabel, size, 500) > room) continue;
    // Centre the ink (descent below the baseline to ascent above) across the spine.
    const x = panels.spine.x + panels.spine.width / 2 - (pt(font.ascent * size) - pt(-font.descent * size)) / 2;
    labels.push({ text: spineLabel, x, y: panels.spine.y + panels.spine.height / 2, size, weight: 500, anchor: 'middle', vertical: true, region: 'spine' });
    break;
  }

  return {
    binding: 'paperback',
    trim,
    paper,
    pageCount: layout.pageCount,
    layout,
    width,
    height,
    pixels: { width: coverPixels(width), height: coverPixels(height), dpi: COVER.minImageDpi },
    bleed,
    cover,
    trimBox,
    bleedArea,
    folds: [panels.spine.x, panels.spine.x + panels.spine.width],
    panels,
    safeZones,
    spineText: {
      allowed: layout.spineText.allowed,
      minPages: layout.spineText.minPages,
      clearance: layout.spineText.clearance,
      area: spineArea,
    },
    barcode,
    legend,
    labels,
  };
}

/** The box each label region keeps its labels inside. */
export function regionBox(template: CoverTemplate, region: LabelRegion): Box {
  switch (region) {
    case 'back':
      return template.safeZones.back;
    case 'front':
      return template.safeZones.front;
    case 'spine':
      return template.panels.spine;
    case 'barcode':
      return template.barcode;
  }
}
