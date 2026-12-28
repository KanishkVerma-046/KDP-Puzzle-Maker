import {
  creditDefault,
  fitMazeSheet,
  isSheetCount,
  mazeDrawing,
  printableLayout,
  SHADES,
  svgPathData,
  type PdfFontId,
  type Point,
  type PrintablePageSize,
  type PuzzleMode,
} from '@lib/pdf/fit';
import { printedTitle } from '@lib/printable-text';
import type { MazeResult } from '@lib/puzzles';

/*
 * A maze printable page (one maze or a sheet of up to 6) as plain drawing data for the web
 * preview: the same layout and drawing the PDF writer uses (printableLayout + fitMazeSheet +
 * mazeDrawing), in SVG coordinates (points, y down). The preview SVG renders this, so it
 * shows the PDF's page: same walls, same markers, same solution path.
 */

export interface MazeText {
  text: string;
  /** Left end of the baseline. */
  x: number;
  y: number;
  size: number;
  font: PdfFontId;
  anchor: 'start';
  /** The PDF's fill: every maze text is black. */
  shade: number;
  role: 'heading' | 'label' | 'marker' | 'credit';
}

export interface MazeLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface MazePageMaze {
  /** Wall segments, square-capped, all one width. */
  walls: MazeLine[];
  wallWidth: number;
  /** A circular maze's walls along the circles, as SVG path data. */
  arcs?: string;
  /** A hex or circular maze's walls are round-capped. */
  wallCap?: 'round';
  /** The solution through the openings and cell centres, in the answer grey; null on the puzzle page. */
  path: { points: Point[]; width: number; d?: string } | null;
  /** Start and Finish arrows: a butt-capped shaft and a filled head (tip first). */
  arrows: { shaft: MazeLine & { width: number }; head: [Point, Point, Point] }[];
}

export interface MazePage {
  width: number;
  height: number;
  mazes: MazePageMaze[];
  texts: MazeText[];
}

export interface MazePageOptions {
  pageSize: PrintablePageSize;
  title: string;
  credit: boolean | null;
  mode: PuzzleMode;
  minCellSizeIn: number;
  /** "Easy", after the page heading. */
  difficultyLabel: string;
  /** Number the mazes from here (printable packs): see fitMazeSheet. */
  firstNumber?: number;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/** The page the PDF draws for these mazes (page 1 puzzles, page 2 answers), or why it doesn't fit. */
export function mazePage(
  results: readonly MazeResult[],
  { pageSize, title, credit, mode, minCellSizeIn, difficultyLabel, firstNumber }: MazePageOptions,
): { ok: true; page: MazePage } | { ok: false; error: string } {
  const count = results.length;
  if (!isSheetCount(count)) return { ok: false, error: `A sheet holds 1, 2, 4 or 6 mazes, not ${count}.` };
  const printable = printableLayout(pageSize, { page: mode === 'answer' ? 2 : 1, credit: credit ?? creditDefault(pageSize), largePrint: false });
  const shownTitle = printedTitle(title, false);
  const { cols, rows, settings } = results[0]!;
  const fit = fitMazeSheet(printable.box, {
    count,
    mode,
    spec: { cols, rows, endpoints: settings.endpoints, ...(settings.cellStyle && { cellStyle: settings.cellStyle }) },
    exitSides: results.map((m) => m.openings[1].side),
    minCellSizeIn,
    difficultyLabel,
    ...(shownTitle && { title: shownTitle }),
    ...(firstNumber !== undefined && { firstNumber }),
  });
  if (!fit.ok) return { ok: false, error: fit.error };
  const { height } = printable.size;
  const flip = (y: number) => round(height - y);
  const pt = (p: Point): Point => ({ x: round(p.x), y: flip(p.y) });
  const line = (from: Point, to: Point): MazeLine => ({ x1: round(from.x), y1: flip(from.y), x2: round(to.x), y2: flip(to.y) });
  const page: MazePage = { width: printable.size.width, height, mazes: [], texts: [] };
  const text = (t: { text: string; x: number; y: number; font: PdfFontId; size: number }, role: MazeText['role']) =>
    page.texts.push({ text: t.text, x: round(t.x), y: flip(t.y), size: t.size, font: t.font, anchor: 'start', shade: SHADES.black, role });

  const { heading, puzzles } = fit.layout;
  if (heading) text({ ...heading, y: heading.baseline }, 'heading');
  puzzles.forEach((layout, i) => {
    const drawing = mazeDrawing(layout, results[i]!, mode);
    if (drawing.heading) text({ ...drawing.heading, y: drawing.heading.baseline }, count === 1 ? 'heading' : 'label');
    page.mazes.push({
      walls: drawing.walls.map((w) => line(w.from, w.to)),
      wallWidth: drawing.wallWidth,
      ...(drawing.wallCap === 'round' && { wallCap: 'round' as const }),
      path: drawing.path && { points: drawing.path.points.map(pt), width: drawing.path.width, ...(drawing.path.commands && { d: svgPathData(drawing.path.commands, height) }) },
      ...(drawing.arcs && { arcs: svgPathData(drawing.arcs, height) }),
      arrows: drawing.markers.map((m) => ({ shaft: { ...line(m.shaft.from, m.shaft.to), width: m.shaft.width }, head: [pt(m.head[0]), pt(m.head[1]), pt(m.head[2])] })),
    });
    for (const m of drawing.markers) text(m.label, 'marker');
  });
  if (printable.credit) text({ ...printable.credit, y: printable.credit.baseline }, 'credit');
  return { ok: true, page };
}
