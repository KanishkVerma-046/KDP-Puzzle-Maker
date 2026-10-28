import { inToPt, ptToIn } from '@lib/kdp';
import type { MazeEndpoints, MazeResult, MazeSide as Side } from '@lib/puzzles';
import { toWallSegments } from '@lib/puzzles/maze/segments';
import { fontMetrics, type PdfFontId } from './fonts';
import { ANSWER_SHADE } from './guards';
import { centredBaseline, doesntFit, layoutHeading, puzzleHeading, type DoesntFit, type HeadingLayout, type PuzzleMode } from './layout';
import type { Box, PdfPage, Point } from './page';
import { measureText } from './text';
import { mostCells, type ThumbnailOptions } from './wordsearch';

/*
 * Maze page: heading, then the maze centred below with a "Start" arrow and label outside
 * the entrance and a "Finish" one outside the exit. Walls are black lines with square
 * caps, so corners and T-junctions close; their width scales with the cell. The answer
 * is a solid grey line through the cell centres (see docs/decisions.md for why solid).
 *
 * Room for the markers is reserved before the maze exists: a band above (the entrance is
 * always in the top wall), one below, and for 'farthest' exits also one beside the maze,
 * since that exit can be on any side. The cell size comes from that reservation alone,
 * so the fit check and the drawing agree; the drawing only moves the maze into place.
 */

export interface MazeStyle {
  fonts: { heading: PdfFontId; label: PdfFontId };
  heading: { size: number; minSize: number };
  /** Start/Finish label size; 0 for no markers (thumbnails). */
  labelSize: number;
  /** Markers grow with the minimum cell up to this factor (big kids' cells get big labels); 1 = fixed. */
  markerGrowth: number;
  /** Width as a share of the cell, clamped. */
  wall: { ratio: number; min: number; max: number };
  path: { ratio: number; min: number; max: number };
  maxCell: number;
  /** Smallest cell for thumbnails (pages take the caller's minCellSizeIn). */
  minCellIn: number;
  arrow: { length: number; headLength: number; headWidth: number; shaft: number; clear: number; gap: number };
}

const STANDARD: MazeStyle = {
  fonts: { heading: 'geist-semibold', label: 'geist-medium' },
  heading: { size: 18, minSize: 12 },
  labelSize: 10,
  markerGrowth: 1.5,
  wall: { ratio: 0.075, min: 0.75, max: 2.5 },
  path: { ratio: 0.25, min: 0.75, max: 6 },
  maxCell: 72,
  minCellIn: 0,
  arrow: { length: 14, headLength: 6, headWidth: 6, shaft: 1, clear: 2, gap: 3 },
};

const LARGE_PRINT: MazeStyle = {
  ...STANDARD,
  fonts: { heading: 'atkinson-bold', label: 'atkinson-bold' },
  heading: { size: 24, minSize: 16 },
  labelSize: 16,
  markerGrowth: 1,
  arrow: { length: 20, headLength: 9, headWidth: 9, shaft: 1.5, clear: 3, gap: 4 },
};

export const MAZE_STYLES = {
  standard: STANDARD,
  largePrint: LARGE_PRINT,
  thumbnail: {
    ...STANDARD,
    fonts: { heading: 'geist-medium', label: 'geist-medium' },
    heading: { size: 9, minSize: 7 },
    labelSize: 0,
    wall: { ratio: 0.075, min: 0.75, max: 1.5 },
    path: { ratio: 0.25, min: 0.75, max: 3 },
    maxCell: 24,
    minCellIn: 0.05,
  },
  thumbnailLargePrint: {
    ...LARGE_PRINT,
    heading: { size: 16, minSize: 16 },
    labelSize: 0,
    wall: { ratio: 0.075, min: 0.75, max: 1.5 },
    path: { ratio: 0.25, min: 0.75, max: 3 },
    maxCell: 24,
    minCellIn: 0.05,
  },
} as const satisfies Record<string, MazeStyle>;

/** What a maze page needs to be laid out; known before the maze exists, except the exit side. */
export interface MazeSpec {
  cols: number;
  rows: number;
  endpoints: MazeEndpoints;
  /** The exit's side once the maze exists; places the maze. Without it there's no position. */
  exitSide?: Side;
}

export interface MazeDrawOptions {
  mode: PuzzleMode;
  /** Smallest printed cell, in inches: 0.4 for kids' mazes, 0.15 for adults'. */
  minCellSizeIn: number;
  largePrint?: boolean;
  title?: string;
  puzzleNumber?: number;
}

export interface MazeMarkers {
  labelSize: number;
  arrow: MazeStyle['arrow'];
}

export interface MazeLayout {
  style: MazeStyle;
  heading: HeadingLayout | null;
  /** Start/Finish label and arrow sizes. */
  markers: MazeMarkers;
  cell: number;
  wall: number;
  pathWidth: number;
  /** Where the cells go (walls are centred on its edges); null until the exit side is known. */
  maze: Box | null;
}

export type MazeFit = ({ ok: true; layout: MazeLayout } | DoesntFit) & { largest: { cols: number; rows: number } | null };

export const mazeSpec = (maze: MazeResult): MazeSpec => ({
  cols: maze.cols,
  rows: maze.rows,
  endpoints: maze.settings.endpoints,
  exitSide: maze.openings[1].side,
});

const LABELS = { start: 'Start', finish: 'Finish' } as const;
const clamp = (v: number, { ratio, min, max }: { ratio: number; min: number; max: number }) => Math.min(max, Math.max(min, v * ratio));

/**
 * Marker sizes for a minimum cell: the style's at 20 pt cells and under, growing with the
 * cell up to markerGrowth (0.4 in kids' cells: 1.44×). Depends only on the options, so
 * the fit check knows the bands before the maze exists.
 */
function markersFor(style: MazeStyle, minCell: number): MazeMarkers {
  const f = Math.min(style.markerGrowth, Math.max(1, minCell / 20));
  const a = style.arrow;
  return {
    labelSize: style.labelSize * f,
    arrow: { length: a.length * f, headLength: a.headLength * f, headWidth: a.headWidth * f, shaft: a.shaft * f, clear: a.clear * f, gap: a.gap * f },
  };
}

/** How far past the maze edge the markers on one side reach (0 without markers). */
function bands(style: MazeStyle, { labelSize, arrow }: MazeMarkers) {
  if (!labelSize) return { vertical: 0, horizontal: 0 };
  const font = fontMetrics(style.fonts.label);
  const { length, clear, gap } = arrow;
  const labelWidth = Math.max(...Object.values(LABELS).map((t) => measureText(font, t, labelSize)));
  return {
    vertical: clear + length + gap + (font.ascent - font.descent) * labelSize,
    horizontal: clear + length + gap + labelWidth,
  };
}

/** Half the widest stroke at the maze edge: walls with square caps, the path's round end. */
const edgeOf = (style: MazeStyle) => Math.max(style.wall.max, style.path.max) / 2;

function layout(
  style: MazeStyle,
  box: Box,
  { cols, rows, endpoints, exitSide }: MazeSpec,
  headingText: string | null,
  minCell: number,
  thumbnail = false,
): MazeFit {
  const head = layoutHeading(headingText, box, { font: style.fonts.heading, ...style.heading });
  if (!head.ok) return { ...head, largest: null };
  const { heading, top } = head;
  const markers = markersFor(style, minCell);
  const band = bands(style, markers);
  const edge = edgeOf(style);
  // Worst case for the exit: below the maze for 'corners'; any side for 'farthest'.
  const side = endpoints === 'farthest' ? band.horizontal : 0;
  const width = box.width - 2 * edge - side;
  const height = top - box.y - 2 * edge - 2 * band.vertical;
  const maxCols = mostCells(width, minCell);
  const maxRows = mostCells(height, minCell);
  const largest = maxCols >= 2 && maxRows >= 2 ? { cols: maxCols, rows: maxRows } : null;
  const cell = Math.min(width / cols, height / rows, style.maxCell);

  if (!(cell >= minCell)) {
    const why = `This ${cols} × ${rows} maze doesn’t fit: its cells would be ${Math.floor(ptToIn(Math.max(0, cell)) * 100) / 100} in, under the ${ptToIn(minCell)} in minimum.`;
    if (thumbnail) return { ...doesntFit(`${why} Put fewer solutions on each page or choose a larger trim size.`), largest };
    if (!largest) return { ...doesntFit(`${why} This page is too small for it; choose a larger trim size.`), largest };
    return { ...doesntFit(`${why} Use at most ${maxCols} columns and ${maxRows} rows, or choose a larger trim size.`), largest };
  }

  let maze: Box | null = null;
  if (exitSide) {
    const w = cols * cell;
    const h = rows * cell;
    // The bands this maze actually uses: the entrance's above, the exit's on its side.
    const left = exitSide === 'W' ? band.horizontal : 0;
    const right = exitSide === 'E' ? band.horizontal : 0;
    const below = exitSide === 'S' ? band.vertical : 0;
    const blockWidth = left + edge + w + edge + right;
    const blockHeight = band.vertical + edge + h + edge + below;
    const x = box.x + (box.width - blockWidth) / 2 + left + edge;
    // Pages centre the maze in the room below the heading; thumbnails sit under their label.
    const blockTop = thumbnail ? top : top - (top - box.y - blockHeight) / 2;
    maze = { x, y: blockTop - band.vertical - edge - h, width: w, height: h };
  }
  return {
    ok: true,
    layout: { style, heading, markers, cell, wall: clamp(cell, style.wall), pathWidth: clamp(cell, style.path), maze },
    largest,
  };
}

/**
 * Fit check for a maze page: the cell, wall and path sizes the renderer will use, or the
 * "doesn't fit" error when cells would come out under `minCellSizeIn`; either way the
 * largest cols × rows that fit. No fonts or maze needed.
 */
export function fitMaze(box: Box, spec: MazeSpec & MazeDrawOptions): MazeFit {
  const style = spec.largePrint ? MAZE_STYLES.largePrint : MAZE_STYLES.standard;
  return layout(style, box, spec, puzzleHeading(spec), inToPt(spec.minCellSizeIn));
}

export function fitMazeThumbnail(box: Box, spec: MazeSpec, { label, largePrint = false }: ThumbnailOptions): MazeFit {
  const style = largePrint ? MAZE_STYLES.thumbnailLargePrint : MAZE_STYLES.thumbnail;
  return layout(style, box, spec, label, inToPt(style.minCellIn), true);
}

const OUTWARD: Record<Side, Point> = { N: { x: 0, y: 1 }, S: { x: 0, y: -1 }, E: { x: 1, y: 0 }, W: { x: -1, y: 0 } };

function render(page: PdfPage, box: Box, fit: MazeLayout, maze: MazeResult, mode: PuzzleMode): void {
  const { style, heading, cell, wall, pathWidth } = fit;
  const m = fit.maze!;
  if (heading) page.text(heading.text, { x: heading.x, y: heading.baseline, font: heading.font, size: heading.size });

  const at = (x: number, y: number): Point => ({ x: m.x + x * cell, y: m.y + m.height - y * cell });
  const centre = (i: number) => at((i % maze.cols) + 0.5, Math.floor(i / maze.cols) + 0.5);
  /** Midpoint of a cell's side, on the wall line. */
  const opening = (i: number, side: Side): Point => {
    const c = centre(i);
    const d = OUTWARD[side];
    return { x: c.x + (d.x * cell) / 2, y: c.y + (d.y * cell) / 2 };
  };

  if (mode === 'answer') {
    const [entrance, exit] = maze.openings;
    const points = [opening(entrance.cell, entrance.side), ...maze.solutionPath.map(centre), opening(exit.cell, exit.side)];
    // Keep only the turns: collinear points add nothing.
    const turns = points.filter((p, k) => {
      const a = points[k - 1];
      const b = points[k + 1];
      return !a || !b || Math.abs((p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x)) > 1e-9;
    });
    page.polyline(turns, { width: pathWidth, shade: ANSWER_SHADE }, { role: 'answer', cap: 'round' });
  }

  for (const s of toWallSegments(maze)) page.line(at(s.x1, s.y1), at(s.x2, s.y2), { width: wall }, { cap: 'square' });

  const { labelSize, arrow } = fit.markers;
  if (labelSize) {
    const edge = edgeOf(style);
    const font = fontMetrics(style.fonts.label);
    const { length, headLength, headWidth, shaft, clear, gap } = arrow;
    const labels: Box[] = [];
    maze.openings.forEach(({ cell: i, side }, k) => {
      const p = opening(i, side);
      const d = OUTWARD[side];
      const near = { x: p.x + d.x * (edge + clear), y: p.y + d.y * (edge + clear) };
      const far = { x: near.x + d.x * length, y: near.y + d.y * length };
      // The entrance arrow points in, the exit arrow points out.
      const [tail, tip] = k === 0 ? [far, near] : [near, far];
      const u = { x: (tip.x - tail.x) / length, y: (tip.y - tail.y) / length };
      const base = { x: tip.x - u.x * headLength, y: tip.y - u.y * headLength };
      page.line(tail, base, { width: shaft });
      const n = { x: -u.y * (headWidth / 2), y: u.x * (headWidth / 2) };
      page.path(
        [
          { op: 'M', ...tip },
          { op: 'L', x: base.x + n.x, y: base.y + n.y },
          { op: 'L', x: base.x - n.x, y: base.y - n.y },
          { op: 'Z' },
        ],
        { fill: 1 },
        { join: 'miter' },
      );

      const text = k === 0 ? LABELS.start : LABELS.finish;
      const w = measureText(font, text, labelSize);
      const tall = (font.ascent - font.descent) * labelSize;
      let x: number;
      let y: number;
      if (d.x === 0) {
        x = Math.min(Math.max(p.x - w / 2, box.x), box.x + box.width - w);
        y = d.y > 0 ? far.y + gap - font.descent * labelSize : far.y - gap - font.ascent * labelSize;
        // Two labels on the top band (a 'farthest' exit in the top wall): set the second beside the first.
        const other = labels[0];
        if (other && Math.abs(other.y - (y + font.descent * labelSize)) < 1e-6 && x < other.x + other.width + gap && other.x < x + w + gap) {
          x = Math.min(other.x + other.width + gap, box.x + box.width - w);
        }
      } else {
        x = d.x > 0 ? far.x + gap : far.x - gap - w;
        const baseline = centredBaseline(style.fonts.label, labelSize, p.y);
        y = Math.min(Math.max(baseline, box.y - font.descent * labelSize), box.y + box.height - font.ascent * labelSize);
      }
      labels.push({ x, y: y + font.descent * labelSize, width: w, height: tall });
      page.text(text, { x, y, font: style.fonts.label, size: labelSize });
    });
  }
}

/**
 * Draws a maze into `box`: heading, walls, Start and Finish markers, and in answer mode
 * the solution path in the answer shade. Returns fitMaze's answer; draws nothing when it
 * doesn't fit.
 */
export function drawMaze(page: PdfPage, box: Box, maze: MazeResult, options: MazeDrawOptions): MazeFit {
  const fit = fitMaze(box, { ...mazeSpec(maze), ...options });
  if (fit.ok) render(page, box, fit.layout, maze, options.mode);
  return fit;
}

/** A compact solution: walls, the grey path and a label; no Start/Finish markers. */
export function drawMazeThumbnail(page: PdfPage, box: Box, maze: MazeResult, options: ThumbnailOptions): MazeFit {
  const fit = fitMazeThumbnail(box, mazeSpec(maze), options);
  if (fit.ok) render(page, box, fit.layout, maze, 'answer');
  return fit;
}
