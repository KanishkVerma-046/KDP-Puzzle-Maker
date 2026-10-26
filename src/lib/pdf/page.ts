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
  setFillingGrayscaleColor,
  setLineCap,
  setLineJoin,
  setLineWidth,
  setStrokingGrayscaleColor,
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

export interface Stroke {
  /** At least KDP's 0.75 pt. */
  width: number;
  /** Default black. */
  shade?: Shade;
}

export interface PathStyle {
  stroke?: Stroke;
  fill?: Shade;
}

/** What a page recorded about one drawing call (when the document records). */
export type DrawnElement =
  | { kind: 'path'; bbox: Box; stroke?: { width: number; shade: Shade }; fill?: Shade }
  | { kind: 'text'; bbox: Box; text: string; font: PdfFontId; size: number };

export interface TextOptions {
  /** Left end of the baseline. */
  x: number;
  y: number;
  font: PdfFontId;
  size: number;
}

/**
 * One PDF page. Every drawing goes through these methods, which apply the KDP guards
 * (line ≥ 0.75 pt, shades from SHADES, text ≥ 7 pt), draw in DeviceGray, and record each
 * element's bounding box when the document records. Strokes use round joins and butt
 * caps (rectangles: miter joins at their right angles), so a stroke reaches at most half
 * its width past the path: that's the recorded box.
 */
export class PdfPage {
  readonly elements: DrawnElement[] = [];
  /** Each font's resource name on this page, registered on first use (pdf-lib's drawText adds one per call). */
  readonly #fontKeys = new Map<PdfFontId, PDFName>();

  constructor(
    readonly doc: PdfDocument,
    readonly page: PDFPage,
  ) {}

  get width(): number {
    return this.page.getWidth();
  }

  get height(): number {
    return this.page.getHeight();
  }

  /** Any path: outlined, filled, or both. */
  path(commands: readonly PathCommand[], style: PathStyle, join: LineJoinStyle = LineJoinStyle.Round): void {
    const { stroke, fill } = style;
    if (!stroke && fill === undefined) throw new PdfGuardError('A path needs a stroke, a fill or both.');
    if (stroke) {
      assertLineWidth(stroke.width);
      assertShade(stroke.shade ?? SHADES.black);
    }
    if (fill !== undefined) assertShade(fill);
    if (commands[0]?.op !== 'M') throw new PdfGuardError('A path must start with a move (M).');

    const ops: PDFOperator[] = [pushGraphicsState()];
    if (stroke) {
      ops.push(
        setLineWidth(stroke.width),
        setStrokingGrayscaleColor(1 - (stroke.shade ?? SHADES.black)),
        setLineJoin(join),
        setLineCap(LineCapStyle.Butt),
      );
    }
    if (fill !== undefined) ops.push(setFillingGrayscaleColor(1 - fill));
    const xs: number[] = [];
    const ys: number[] = [];
    for (const c of commands) {
      if (c.op === 'M' || c.op === 'L') {
        ops.push(c.op === 'M' ? moveTo(c.x, c.y) : lineTo(c.x, c.y));
        xs.push(c.x);
        ys.push(c.y);
      } else if (c.op === 'C') {
        ops.push(appendBezierCurve(c.x1, c.y1, c.x2, c.y2, c.x, c.y));
        // A Bézier lies inside its control points' hull: their box is a safe bound.
        xs.push(c.x1, c.x2, c.x);
        ys.push(c.y1, c.y2, c.y);
      } else {
        ops.push(closePath());
      }
    }
    for (const n of [...xs, ...ys]) {
      if (!Number.isFinite(n)) throw new PdfGuardError(`Path coordinate ${n} is not a finite number.`);
    }
    ops.push(stroke && fill !== undefined ? fillAndStroke() : stroke ? strokePath() : fillPath(), popGraphicsState());
    this.page.pushOperators(...ops);

    if (this.doc.record) {
      const pad = stroke ? stroke.width / 2 : 0;
      const x = Math.min(...xs) - pad;
      const y = Math.min(...ys) - pad;
      this.elements.push({
        kind: 'path',
        bbox: { x, y, width: Math.max(...xs) + pad - x, height: Math.max(...ys) + pad - y },
        ...(stroke && { stroke: { width: stroke.width, shade: stroke.shade ?? SHADES.black } }),
        ...(fill !== undefined && { fill }),
      });
    }
  }

  line(from: Point, to: Point, stroke: Stroke): void {
    this.path(
      [
        { op: 'M', ...from },
        { op: 'L', ...to },
      ],
      { stroke },
    );
  }

  polyline(points: readonly Point[], stroke: Stroke, { closed = false }: { closed?: boolean } = {}): void {
    if (points.length < 2) throw new PdfGuardError('A polyline needs at least 2 points.');
    const [first, ...rest] = points;
    const commands: PathCommand[] = [{ op: 'M', ...first! }, ...rest.map((p) => ({ op: 'L' as const, ...p }))];
    if (closed) commands.push({ op: 'Z' });
    this.path(commands, { stroke });
  }

  /** A rectangle, outlined and/or filled. The outline is centred on the edges. */
  rect(box: Box, style: PathStyle): void {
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
      LineJoinStyle.Miter,
    );
  }

  /** A filled rectangle with no outline. */
  fill(box: Box, shade: Shade): void {
    this.rect(box, { fill: shade });
  }

  /** One line of black text, left end of its baseline at (x, y). */
  text(text: string, { x, y, font: id, size }: TextOptions): void {
    assertFontSize(size);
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
    this.page.pushOperators(
      ...drawText(font.pdfFont.encodeText(text), { x, y, size, font: key, color: grayscale(0), rotate: zero, xSkew: zero, ySkew: zero }),
    );
    if (this.doc.record) {
      const width = font.pdfFont.widthOfTextAtSize(text, size);
      this.elements.push({
        kind: 'text',
        bbox: { x, y: y + font.descent * size, width, height: (font.ascent - font.descent) * size },
        text,
        font: id,
        size,
      });
    }
  }
}
