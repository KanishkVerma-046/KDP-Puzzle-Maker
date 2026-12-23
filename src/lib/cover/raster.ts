import { yieldToEventLoop } from '@lib/workers/yield';
import { drawnText, type CoverTemplate } from './template';
import { templateDrawing, type Line, type TemplateOp } from './drawing';
import { createPngEncoder } from './png';
import type { TemplateBackground } from './svg';

/*
 * The template as a 300 DPI PNG, drawn on a canvas in horizontal strips. iPhone Safari
 * caps a canvas at about 16.7 million pixels, and the largest KDP covers pass that
 * (8.27 × 11.69 in at 730 pages on cream is 5585 × 3582 px, 20 million), so each strip
 * stays well under the cap, is drawn with the same operations shifted up by its top
 * row, and goes straight into the streaming PNG encoder. The page gets a turn before each
 * step, so a large cover never blocks it from start to finish.
 */

/** Pixels per strip: a quarter of iPhone Safari's ~16.7 million, leaving room for the page's own canvases. */
export const STRIP_PIXELS = 4_000_000;

/** The 2D context calls the drawing uses (a fake in tests). */
export interface Context2D {
  fillStyle: string | CanvasGradient | CanvasPattern;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  globalAlpha: number;
  lineWidth: number;
  lineCap: CanvasLineCap;
  lineJoin: CanvasLineJoin;
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  setLineDash(segments: number[]): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  strokeRect(x: number, y: number, w: number, h: number): void;
  clearRect(x: number, y: number, w: number, h: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  stroke(): void;
  fillText(text: string, x: number, y: number): void;
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  rotate(angle: number): void;
  getImageData(x: number, y: number, w: number, h: number): { data: Uint8ClampedArray };
}

export interface CanvasLike {
  width: number;
  height: number;
  getContext(type: '2d', options?: { willReadFrequently?: boolean }): Context2D | null;
}

/** Rows per strip for an image this wide: at least 1, at most `maxPixels` in all. */
export const stripRows = (width: number, maxPixels: number): number => Math.max(1, Math.floor(maxPixels / width));

export interface DrawOptions {
  /** Pixels per inch. */
  scale: number;
  /** The strip's top row in the full image, in pixels. */
  top: number;
  /** CSS font family list for the labels. */
  fontFamily: string;
}

const PT = 72;

function applyLine(ctx: Context2D, line: Line, scale: number) {
  ctx.strokeStyle = line.color.hex;
  ctx.lineWidth = (line.width / PT) * scale;
  ctx.setLineDash(line.dash ? line.dash.map((d) => (d / PT) * scale) : []);
}

/** Draws the operations onto a strip whose top edge is image row `top`. */
export function drawOps(ctx: Context2D, ops: readonly TemplateOp[], { scale, top, fontFamily }: DrawOptions): void {
  // Pixel positions snapped to 1/64 px, so taking off the strip's top row is exact: every
  // strip then rasterises an edge with the same coverage as one pass over the whole image.
  const snap = (px: number) => Math.round(px * 64) / 64;
  const X = (inches: number) => snap(inches * scale);
  const Y = (inches: number) => snap(inches * scale) - top;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
  for (const op of ops) {
    if (op.kind === 'rect') {
      const { x, y, width, height } = op.box;
      const [left, right, upper, lower] = [X(x), X(x + width), Y(y), Y(y + height)];
      if (op.fill) {
        ctx.globalAlpha = op.fill.opacity;
        ctx.fillStyle = op.fill.color.hex;
        ctx.fillRect(left, upper, right - left, lower - upper);
        ctx.globalAlpha = 1;
      }
      if (op.stroke) {
        applyLine(ctx, op.stroke, scale);
        ctx.strokeRect(left, upper, right - left, lower - upper);
      }
    } else if (op.kind === 'line') {
      applyLine(ctx, op.stroke, scale);
      ctx.beginPath();
      ctx.moveTo(X(op.x1), Y(op.y1));
      ctx.lineTo(X(op.x2), Y(op.y2));
      ctx.stroke();
    } else {
      const { label } = op;
      ctx.fillStyle = op.color.hex;
      ctx.font = `${label.weight} ${(label.size / PT) * scale}px ${fontFamily}`;
      ctx.textAlign = label.anchor === 'middle' ? 'center' : 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.save();
      ctx.translate(X(label.x), Y(label.y));
      if (label.vertical) ctx.rotate(Math.PI / 2);
      ctx.fillText(drawnText(label.text), 0, 0);
      ctx.restore();
    }
  }
  ctx.setLineDash([]);
}

export interface RasterOptions {
  background: TemplateBackground;
  /** CSS font family list; default Geist with fallbacks. */
  fontFamily?: string;
  maxStripPixels?: number;
  /** Makes a canvas (default: a DOM canvas). */
  createCanvas?: (width: number, height: number) => CanvasLike;
  /** Called after each strip with the rows done so far. */
  onProgress?: (rowsDone: number, rows: number) => void;
  signal?: AbortSignal;
}

function domCanvas(width: number, height: number): CanvasLike {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas as unknown as CanvasLike;
}

/**
 * Draws any operations over a `width` × `height` pixel image strip by strip and returns
 * each strip's RGBA rows in order (to the callback). Shared by the PNG and the tests.
 */
export async function renderStrips(
  { width, height, scale, ops, background, fontFamily, maxStripPixels = STRIP_PIXELS, createCanvas = domCanvas, signal, pause = yieldToEventLoop }: {
    width: number;
    height: number;
    scale: number;
    ops: readonly TemplateOp[];
    background: TemplateBackground;
    fontFamily: string;
    maxStripPixels?: number;
    createCanvas?: (width: number, height: number) => CanvasLike;
    signal?: AbortSignal;
    /** Awaited before each strip is drawn and before it is encoded (default: a turn of the event loop). */
    pause?: () => Promise<void>;
  },
  onStrip: (rgba: Uint8ClampedArray, rows: number, top: number) => Promise<void>,
): Promise<void> {
  const rowsPerStrip = Math.min(height, stripRows(width, maxStripPixels));
  const canvas = createCanvas(width, rowsPerStrip);
  try {
    for (let top = 0; top < height; top += rowsPerStrip) {
      await pause();
      signal?.throwIfAborted();
      const rows = Math.min(rowsPerStrip, height - top);
      // A CPU canvas from the start: Chrome moves a GPU canvas to the CPU after its first read,
      // so later strips would rasterise differently from the first (seen in T23's browser check).
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('This browser couldn’t make a canvas for the PNG.');
      ctx.clearRect(0, 0, width, rowsPerStrip);
      if (background === 'white') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, rowsPerStrip);
      }
      drawOps(ctx, ops, { scale, top, fontFamily });
      const { data } = ctx.getImageData(0, 0, width, rows);
      await pause();
      await onStrip(data, rows, top);
    }
  } finally {
    // Free the strip's memory at once (Safari counts canvas memory across the page).
    canvas.width = 0;
    canvas.height = 0;
  }
}

export const DEFAULT_FONT_FAMILY = 'Geist, Arial, Helvetica, sans-serif';

/** The template as a PNG at its own DPI (300), every side rounded up to whole pixels. */
export async function templatePng(template: CoverTemplate, options: RasterOptions): Promise<Blob> {
  const { width, height, dpi } = template.pixels;
  const encoder = createPngEncoder({ width, height, alpha: options.background === 'transparent', dpi });
  await renderStrips(
    {
      width,
      height,
      scale: dpi,
      ops: templateDrawing(template),
      background: options.background,
      fontFamily: options.fontFamily ?? DEFAULT_FONT_FAMILY,
      ...(options.maxStripPixels !== undefined && { maxStripPixels: options.maxStripPixels }),
      ...(options.createCanvas && { createCanvas: options.createCanvas }),
      ...(options.signal && { signal: options.signal }),
    },
    async (rgba, rows, top) => {
      await encoder.addRows(rgba, rows);
      options.onProgress?.(top + rows, height);
    },
  );
  return encoder.finish();
}
