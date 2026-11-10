import {
  appendBezierCurve,
  closePath,
  degrees,
  drawText,
  fill as fillPath,
  fillAndStroke,
  grayscale,
  LineCapStyle,
  LineJoinStyle,
  lineTo,
  moveTo,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  setDashPattern,
  setFillingGrayscaleColor,
  setFillingRgbColor,
  setGraphicsState,
  setLineCap,
  setLineJoin,
  setLineWidth,
  setStrokingGrayscaleColor,
  setStrokingRgbColor,
  stroke as strokePath,
  type PDFName,
  type PDFOperator,
  type PDFPage,
} from 'pdf-lib';
import type { PdfFontId } from './fonts';
import type { PdfDocument } from './document';
import { assertFontSize, assertLineWidth, assertShade, PdfGuardError, SHADES, type Shade } from './guards';

/** A rectangle in PDF points, origin at the bottom-left of the page (a `ContentBox` fits). */
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Path commands in page points: move, line, cubic Bézier, close. */
export type PathCommand =
  | { op: 'M'; x: number; y: number }
  | { op: 'L'; x: number; y: number }
  | { op: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
  | { op: 'Z' };

/**
 * What a page is for. 'interior' (every KDP interior and printable): DeviceGray only, from
 * SHADES. 'template' (the cover template, a design guide deleted before export, never
 * printed): colour and transparency allowed too. Only `addTemplatePage` makes one.
 */
export type PageMode = 'interior' | 'template';

/** An RGB colour (0–1 channels) with optional opacity: template pages only. */
export interface PdfColor {
  readonly rgb: readonly [number, number, number];
  /** 0–1, default 1. */
  readonly opacity?: number;
}

export interface Stroke {
  /** At least KDP's 0.75 pt. */
  width: number;
  /** Default black. */
  shade?: Shade;
  /** Template pages only: draws in this colour instead of the shade. */
  color?: PdfColor;
  /** Dash and gap lengths in points; solid when absent. */
  dash?: readonly [number, number];
}

export interface PathStyle {
  stroke?: Stroke;
  fill?: Shade;
  /** Template pages only: fills in this colour (instead of `fill`). */
  fillColor?: PdfColor;
}

/**
 * What an element is, for the checks: 'answer' marks the answer layer of a solution
 * (drawn in the 60% shade), 'credit' the optional footer line (exempt from large print).
 */
export type ElementRole = 'answer' | 'credit';

/** Line ends: butt (the default), square (reaching half the width past the end), round. */
export type LineCap = 'butt' | 'square' | 'round';

export interface PathOptions {
  role?: ElementRole;
  cap?: LineCap;
  /** Default round; rectangles use miter. */
  join?: 'round' | 'miter';
}

/** What a page recorded about one drawing call (when the document records). */
export type DrawnElement =
  | { kind: 'path'; bbox: Box; stroke?: { width: number; shade: Shade }; fill?: Shade; role?: ElementRole; colored?: true }
  | { kind: 'text'; bbox: Box; text: string; font: PdfFontId; size: number; shade: Shade; role?: ElementRole; colored?: true };

export interface TextOptions {
  /** Left end of the baseline. */
  x: number;
  y: number;
  font: PdfFontId;
  size: number;
  /** Default black. */
  shade?: Shade;
  /** Template pages only: draws in this colour instead of the shade. */
  color?: PdfColor;
  /** A quarter turn clockwise around (x, y): the text reads top to bottom, like a spine title. */
  turn?: 'clockwise';
  role?: ElementRole;
}

const CAPS = { butt: LineCapStyle.Butt, square: LineCapStyle.Projecting, round: LineCapStyle.Round } as const;

/**
 * One PDF page. Every drawing goes through these methods, which apply the KDP guards
 * (line ≥ 0.75 pt, shades from SHADES, text ≥ 7 pt), draw in DeviceGray, and record each
 * element's bounding box when the document records. Strokes use round joins and butt
 * caps unless asked otherwise (rectangles: miter joins at their right angles; maze walls:
 * square caps, so corners close), so a stroke reaches at most half its width past the
 * path, or past a square cap's extended end: that's the recorded box.
 */
export class PdfPage {
  readonly elements: DrawnElement[] = [];
  /** Each font's resource name on this page, registered on first use (pdf-lib's drawText adds one per call). */
  readonly #fontKeys = new Map<PdfFontId, PDFName>();
  /** Transparency states by "fill/stroke" opacity (template pages). */
  readonly #alphaKeys = new Map<string, PDFName>();

  constructor(
    readonly doc: PdfDocument,
    readonly page: PDFPage,
    readonly mode: PageMode = 'interior',
  ) {}

  /** Colour is for template pages only: an interior that asks for it is a bug. */
  #assertColor(color: PdfColor): void {
    if (this.mode !== 'template') {
      throw new PdfGuardError('Colour is only allowed on template pages; KDP interiors are drawn in grey shades.');
    }
    const { rgb: channels, opacity = 1 } = color;
    if (channels.length !== 3 || channels.some((c) => !Number.isFinite(c) || c < 0 || c > 1)) {
      throw new PdfGuardError(`RGB channels must be 3 numbers from 0 to 1, got ${channels.join(', ')}.`);
    }
    if (!Number.isFinite(opacity) || opacity <= 0 || opacity > 1) throw new PdfGuardError(`Opacity must be above 0 and at most 1, got ${opacity}.`);
  }

  /** The graphics state for these opacities, made once per page. */
  #alpha(fill: number, stroke: number): PDFName {
    const key = `${fill}/${stroke}`;
    let name = this.#alphaKeys.get(key);
    if (!name) {
      name = this.page.node.newExtGState('GS', this.doc.pdf.context.obj({ Type: 'ExtGState', ca: fill, CA: stroke }));
      this.#alphaKeys.set(key, name);
    }
    return name;
  }

  get width(): number {
    return this.page.getWidth();
  }

  get height(): number {
    return this.page.getHeight();
  }

  /** Any path: outlined, filled, or both. */
  path(commands: readonly PathCommand[], style: PathStyle, { role, cap = 'butt', join = 'round' }: PathOptions = {}): void {
    const { stroke, fill, fillColor } = style;
    if (!stroke && fill === undefined && !fillColor) throw new PdfGuardError('A path needs a stroke, a fill or both.');
    if (fill !== undefined && fillColor) throw new PdfGuardError('A path takes a fill shade or a fill colour, not both.');
    if (stroke) {
      assertLineWidth(stroke.width);
      assertShade(stroke.shade ?? SHADES.black);
      if (stroke.color) this.#assertColor(stroke.color);
      if (stroke.dash && (stroke.dash.length !== 2 || stroke.dash.some((d) => !Number.isFinite(d) || d <= 0))) {
        throw new PdfGuardError(`A dash needs two positive lengths, got ${stroke.dash.join(', ')}.`);
      }
    }
    if (fill !== undefined) assertShade(fill);
    if (fillColor) this.#assertColor(fillColor);
    if (commands[0]?.op !== 'M') throw new PdfGuardError('A path must start with a move (M).');

    const ops: PDFOperator[] = [pushGraphicsState()];
    const fillAlpha = fillColor?.opacity ?? 1;
    const strokeAlpha = stroke?.color?.opacity ?? 1;
    if (fillAlpha < 1 || strokeAlpha < 1) ops.push(setGraphicsState(this.#alpha(fillAlpha, strokeAlpha)));
    if (stroke) {
      ops.push(
        setLineWidth(stroke.width),
        stroke.color ? setStrokingRgbColor(...stroke.color.rgb) : setStrokingGrayscaleColor(1 - (stroke.shade ?? SHADES.black)),
        setLineJoin(join === 'miter' ? LineJoinStyle.Miter : LineJoinStyle.Round),
        setLineCap(CAPS[cap]),
      );
      if (stroke.dash) ops.push(setDashPattern([...stroke.dash], 0));
    }
    if (fill !== undefined) ops.push(setFillingGrayscaleColor(1 - fill));
    if (fillColor) ops.push(setFillingRgbColor(...fillColor.rgb));
    const xs: number[] = [];
    const ys: number[] = [];
    // Square-cap corners, already exact (not padded again).
    const capXs: number[] = [];
    const capYs: number[] = [];
    let last: Point | null = null;
    for (const c of commands) {
      if (c.op === 'M' || c.op === 'L') {
        ops.push(c.op === 'M' ? moveTo(c.x, c.y) : lineTo(c.x, c.y));
        xs.push(c.x);
        ys.push(c.y);
        if (c.op === 'L' && last && stroke && cap === 'square') {
          // A square cap extends a segment by half the width at an open end: the corners of
          // each segment's extended rectangle bound it (every segment, a safe superset).
          const length = Math.hypot(c.x - last.x, c.y - last.y);
          if (length > 0) {
            const ux = ((c.x - last.x) / length) * (stroke.width / 2);
            const uy = ((c.y - last.y) / length) * (stroke.width / 2);
            for (const [px, py] of [
              [c.x + ux, c.y + uy],
              [last.x - ux, last.y - uy],
            ] as const) {
              capXs.push(px - uy, px + uy);
              capYs.push(py + ux, py - ux);
            }
          }
        }
        last = c;
      } else if (c.op === 'C') {
        ops.push(appendBezierCurve(c.x1, c.y1, c.x2, c.y2, c.x, c.y));
        // A Bézier lies inside its control points' hull: their box is a safe bound.
        xs.push(c.x1, c.x2, c.x);
        ys.push(c.y1, c.y2, c.y);
        last = c;
      } else {
        ops.push(closePath());
      }
    }
    for (const n of [...xs, ...ys, ...capXs, ...capYs]) {
      if (!Number.isFinite(n)) throw new PdfGuardError(`Path coordinate ${n} is not a finite number.`);
    }
    const filled = fill !== undefined || fillColor !== undefined;
    ops.push(stroke && filled ? fillAndStroke() : stroke ? strokePath() : fillPath(), popGraphicsState());
    this.page.pushOperators(...ops);

    if (this.doc.record) {
      const pad = stroke ? stroke.width / 2 : 0;
      const x = Math.min(Math.min(...xs) - pad, ...capXs);
      const y = Math.min(Math.min(...ys) - pad, ...capYs);
      const right = Math.max(Math.max(...xs) + pad, ...capXs);
      const top = Math.max(Math.max(...ys) + pad, ...capYs);
      this.elements.push({
        kind: 'path',
        bbox: { x, y, width: right - x, height: top - y },
        ...(stroke && { stroke: { width: stroke.width, shade: stroke.shade ?? SHADES.black } }),
        ...(fill !== undefined && { fill }),
        ...(role && { role }),
        ...((fillColor || stroke?.color) && { colored: true as const }),
      });
    }
  }

  line(from: Point, to: Point, stroke: Stroke, options?: PathOptions): void {
    this.path(
      [
        { op: 'M', ...from },
        { op: 'L', ...to },
      ],
      { stroke },
      options,
    );
  }

  polyline(points: readonly Point[], stroke: Stroke, { closed = false, ...options }: PathOptions & { closed?: boolean } = {}): void {
    if (points.length < 2) throw new PdfGuardError('A polyline needs at least 2 points.');
    const [first, ...rest] = points;
    const commands: PathCommand[] = [{ op: 'M', ...first! }, ...rest.map((p) => ({ op: 'L' as const, ...p }))];
    if (closed) commands.push({ op: 'Z' });
    this.path(commands, { stroke }, options);
  }

  /** A rectangle, outlined and/or filled. The outline is centred on the edges. */
  rect(box: Box, style: PathStyle, { role }: { role?: ElementRole } = {}): void {
    const { x, y, width, height } = box;
    this.path(
      [
        { op: 'M', x, y },
        { op: 'L', x: x + width, y },
        { op: 'L', x: x + width, y: y + height },
        { op: 'L', x, y: y + height },
        { op: 'Z' },
      ],
      style,
      { role, join: 'miter' },
    );
  }

  /** A filled rectangle with no outline. */
  fill(box: Box, shade: Shade): void {
    this.rect(box, { fill: shade });
  }

  /** One line of text (black unless a shade is given), left end of its baseline at (x, y). */
  text(text: string, { x, y, font: id, size, shade = SHADES.black, color, turn, role }: TextOptions): void {
    assertFontSize(size);
    assertShade(shade);
    if (color) this.#assertColor(color);
    const font = this.doc.font(id);
    for (const ch of text) {
      if (ch !== ' ' && !font.has(ch)) throw new PdfGuardError(`The font ${id} has no glyph for "${ch}".`);
    }
    if (/[\n\r]/.test(text)) throw new PdfGuardError('text() draws one line; wrap text with wrapText() first.');
    let key = this.#fontKeys.get(id);
    if (!key) {
      key = this.page.node.newFontDictionary(font.pdfFont.name, font.pdfFont.ref);
      this.#fontKeys.set(id, key);
    }
    const zero = degrees(0);
    const alpha = color?.opacity !== undefined && color.opacity < 1;
    this.page.pushOperators(
      ...(alpha ? [pushGraphicsState(), setGraphicsState(this.#alpha(color.opacity!, 1))] : []),
      ...drawText(font.pdfFont.encodeText(text), {
        x,
        y,
        size,
        font: key,
        color: color ? rgb(...color.rgb) : grayscale(1 - shade),
        // PDF y runs up: a clockwise quarter turn is -90°.
        rotate: turn === 'clockwise' ? degrees(-90) : zero,
        xSkew: zero,
        ySkew: zero,
      }),
      ...(alpha ? [popGraphicsState()] : []),
    );
    if (this.doc.record) {
      const width = font.pdfFont.widthOfTextAtSize(text, size);
      const from = font.descent * size;
      const thickness = (font.ascent - font.descent) * size;
      this.elements.push({
        kind: 'text',
        // Turned clockwise, the text runs down from y and its tops face +x.
        bbox: turn === 'clockwise' ? { x: x + from, y: y - width, width: thickness, height: width } : { x, y: y + from, width, height: thickness },
        text,
        font: id,
        size,
        shade,
        ...(role && { role }),
        ...(color && { colored: true as const }),
      });
    }
  }
}
