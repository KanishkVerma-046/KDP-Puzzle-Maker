import { DrawSurface, type PathCommand, type PathOptions, type PathStyle, type TextOptions } from './surface';

/*
 * A page display list (T24): a surface that records each drawing call instead of drawing
 * it. Replayed onto a PdfPage it makes exactly the calls the renderer would have made, in
 * the same order (so the PDF is byte-identical); written as SVG (`@lib/pdf/svg-writer`)
 * it is the web preview of the same page. No pdf-lib and no guards here: the guards run
 * when the list reaches the PDF writer, and the preview draws what the PDF would.
 */

export type DisplayOp =
  | { op: 'path'; commands: readonly PathCommand[]; style: PathStyle; options?: PathOptions }
  | { op: 'text'; text: string; options: TextOptions };

export class DisplayList extends DrawSurface {
  readonly ops: DisplayOp[] = [];

  /** Page size in points (the PDF page's MediaBox). */
  constructor(
    readonly pageWidth: number,
    readonly pageHeight: number,
  ) {
    super();
  }

  override get width(): number {
    return this.pageWidth;
  }

  override get height(): number {
    return this.pageHeight;
  }

  override path(commands: readonly PathCommand[], style: PathStyle, options?: PathOptions): void {
    this.ops.push(options === undefined ? { op: 'path', commands, style } : { op: 'path', commands, style, options });
  }

  override text(text: string, options: TextOptions): void {
    this.ops.push({ op: 'text', text, options });
  }

  /** Draws every recorded call onto another surface (a PdfPage), in order. */
  replay(target: DrawSurface): void {
    for (const o of this.ops) {
      if (o.op === 'path') target.path(o.commands, o.style, o.options);
      else target.text(o.text, o.options);
    }
  }
}
