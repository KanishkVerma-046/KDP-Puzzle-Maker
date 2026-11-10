import type { PdfFontId } from './fonts';
import { PdfGuardError, type Shade } from './guards';

/*
 * What every renderer draws on: a page surface in PDF points (origin bottom-left, y up)
 * with two primitives, `path` and `text`, and the shapes built from them. `PdfPage` (the
 * PDF writer, with the KDP guards) and `DisplayList` (a recording for the web preview,
 * T24) are both surfaces, so one drawing makes both outputs. No pdf-lib here: the preview
 * imports this on the main thread.
 */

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

/**
 * A page to draw on. Subclasses supply `path` and `text`; lines, polylines and rectangles
 * are paths, built here once, so every surface receives exactly the same calls.
 */
export abstract class DrawSurface {
  abstract get width(): number;
  abstract get height(): number;

  /** Any path: outlined, filled, or both. */
  abstract path(commands: readonly PathCommand[], style: PathStyle, options?: PathOptions): void;

  /** One line of text (black unless a shade is given), left end of its baseline at (x, y). */
  abstract text(text: string, options: TextOptions): void;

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
}
