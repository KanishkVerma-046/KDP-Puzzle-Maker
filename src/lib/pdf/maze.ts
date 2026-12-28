import { inToPt, ptToIn, withUnit } from '@lib/kdp';
import type { MazeEndpoints, MazeResult, MazeSide as Side } from '@lib/puzzles';
import { circleCells } from '@lib/puzzles/maze/circle';
import type { HexSide, MazeCellStyle, MazeOpening } from '@lib/puzzles/maze/types';
import { hexCentre, hexFieldSize, toCircleWalls, toHexWallSegments, toWallSegments } from '@lib/puzzles/maze/segments';
import { fontMetrics, type PdfFontId } from './fonts';
import { ANSWER_SHADE } from './guards';
import { centredBaseline, doesntFit, layoutHeading, lowerHeading, puzzleHeading, type DoesntFit, type HeadingLayout, type PuzzleMode } from './layout';
import type { Box, DrawSurface, PathCommand, Point } from './surface';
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
  /** The "Puzzle 3" label over each maze when several share a page. */
  label: { size: number; minSize: number };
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
  label: { size: 12, minSize: 10 },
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
  label: { size: 18, minSize: 16 },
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

const OUTWARD: Record<Side, Point> = { N: { x: 0, y: 1 }, S: { x: 0, y: -1 }, E: { x: 1, y: 0 }, W: { x: -1, y: 0 } };

/** Midpoint of each hexagon side from the centre, in cell widths, y down. */
const HEX_MIDPOINTS: Record<HexSide, Point> = {
  E: { x: 0.5, y: 0 }, W: { x: -0.5, y: 0 },
  NE: { x: 0.25, y: -Math.sqrt(3) / 4 }, NW: { x: -0.25, y: -Math.sqrt(3) / 4 },
  SE: { x: 0.25, y: Math.sqrt(3) / 4 }, SW: { x: -0.25, y: Math.sqrt(3) / 4 },
};

/** The most hexagons along one way whose field (`size`, in widths) fits at the smallest width. */
function hexMost(length: number, smallest: number, size: (n: number) => number): number {
  // Rows are closer than a width apart (√3/2), so start above the plain count.
  let n = Math.floor((length / smallest) * 1.25) + 2;
  while (n > 0 && length / size(n) < smallest) n--;
  return n;
}

/** What a maze page needs to be laid out; known before the maze exists, except the exit side. */
export interface MazeSpec {
  cols: number;
  rows: number;
  endpoints: MazeEndpoints;
  /** The exit's side once the maze exists; places the maze. Without it there's no position. */
  exitSide?: Side;
  /**
   * Hexagonal cells. `cell` is then a hexagon's width, flat to flat; the minimum applies to
   * the openings between cells, which are a side long (that width over √3), so a hex maze's
   * narrowest passage is never under the audience's smallest square.
   *
   * A circular maze (cols = rows = rings): `cell` is one ring's depth, the narrowest passage.
   */
  cellStyle?: MazeCellStyle;
}

export interface MazeDrawOptions {
  mode: PuzzleMode;
  /** Smallest printed cell, in inches: 0.4 for kids' mazes, 0.15 for adults'. */
  minCellSizeIn: number;
  largePrint?: boolean;
  title?: string;
  puzzleNumber?: number;
  /** Shown after the heading: "Maze · Easy". */
  difficultyLabel?: string;
  /**
   * One of several mazes on a page: the heading is a small label ("Puzzle 3", the style's
   * `label` size) with the maze right under it, the two centred together in the box (with
   * the room Start and Finish reserve, so the exit side never moves a maze).
   */
  compact?: boolean;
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
  /** The maze with its walls' edge and the marker bands it uses; null with `maze`. */
  block: Box | null;
  /** The box it was laid out in: Start and Finish labels stay inside it. */
  bounds: Box;
}

export type MazeFit = ({ ok: true; layout: MazeLayout } | DoesntFit) & { largest: { cols: number; rows: number } | null };

export const mazeSpec = (maze: MazeResult): MazeSpec => ({
  cols: maze.cols,
  rows: maze.rows,
  endpoints: maze.settings.endpoints,
  exitSide: maze.openings[1].side,
  ...(maze.settings?.cellStyle && { cellStyle: maze.settings.cellStyle }),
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
  { cols, rows, endpoints, exitSide, cellStyle }: MazeSpec,
  headingText: string | null,
  minCell: number,
  { thumbnail = false, compact = false }: { thumbnail?: boolean; compact?: boolean } = {},
): MazeFit {
  const head = layoutHeading(headingText, box, { font: style.fonts.heading, ...(compact ? style.label : style.heading) });
  if (!head.ok) return { ...head, largest: null };
  const { heading, top } = head;
  const markers = markersFor(style, minCell);
  const band = bands(style, markers);
  const edge = edgeOf(style);
  // Worst case for the exit: below the maze for 'corners'; any side for 'farthest'.
  const side = endpoints === 'farthest' ? band.horizontal : 0;
  const width = box.width - 2 * edge - side;
  const height = top - box.y - 2 * edge - 2 * band.vertical;
  const hex = cellStyle === 'hex';
  // The smallest cell width: a hexagon's opening is a side, its width over √3.
  const smallest = hex ? minCell * Math.sqrt(3) : minCell;
  const circle = cellStyle === 'circle';
  // Across a circle is two rings' depth for each ring.
  const ringsIn = circle ? mostCells(Math.min(width, height) / 2, minCell) : 0;
  const maxCols = circle ? ringsIn : hex ? Math.max(0, hexMost(width, smallest, (n) => hexFieldSize(n, 2).width)) : mostCells(width, minCell);
  const maxRows = circle ? ringsIn : hex ? Math.max(0, hexMost(height, smallest, (n) => hexFieldSize(2, n).height)) : mostCells(height, minCell);
  const largest = maxCols >= 2 && maxRows >= 2 ? { cols: maxCols, rows: maxRows } : null;
  const units = circle ? { width: 2 * rows, height: 2 * rows } : hex ? hexFieldSize(cols, rows) : { width: cols, height: rows };
  const cell = Math.min(width / units.width, height / units.height, style.maxCell);

  if (!(cell >= smallest)) {
    const shown = Math.floor(ptToIn(Math.max(0, hex ? cell / Math.sqrt(3) : cell)) * 100) / 100;
    const what = hex ? `This ${cols} × ${rows} hexagon maze doesn’t fit: its openings` : `This ${cols} × ${rows} maze doesn’t fit: its cells`;
    const why = circle
      ? `This ${rows}-ring circular maze doesn’t fit: its paths would be ${withUnit(shown, 'in')}, under the ${withUnit(ptToIn(minCell), 'in')} minimum.`
      : `${what} would be ${withUnit(shown, 'in')}, under the ${withUnit(ptToIn(minCell), 'in')} minimum.`;
    if (thumbnail) return { ...doesntFit(`${why} Put fewer solutions on each page or choose a larger trim size.`), largest };
    if (!largest) return { ...doesntFit(`${why} This page is too small for it; choose ${compact ? 'fewer mazes per page or ' : ''}a larger page size.`), largest };
    if (circle) return { ...doesntFit(`${why} Use at most ${maxRows} rings, or ${compact ? 'fewer mazes per page' : 'choose a larger trim size'}.`), largest };
    if (compact) return { ...doesntFit(`${why} Use at most ${maxCols} columns and ${maxRows} rows, or fewer mazes per page.`), largest };
    return { ...doesntFit(`${why} Use at most ${maxCols} columns and ${maxRows} rows, or choose a larger trim size.`), largest };
  }

  // Compact mazes move label and maze down together: the label and the reserved block
  // (both marker bands, whatever the exit) are centred in the box.
  const dy = compact ? (height - units.height * cell) / 2 : 0;
  let maze: Box | null = null;
  let block: Box | null = null;
  if (exitSide) {
    const w = units.width * cell;
    const h = units.height * cell;
    // The bands this maze actually uses: the entrance's above, the exit's on its side.
    const out = OUTWARD[exitSide];
    const left = out.x < 0 ? band.horizontal : 0;
    const right = out.x > 0 ? band.horizontal : 0;
    const below = out.y < 0 ? band.vertical : 0;
    const blockWidth = left + edge + w + edge + right;
    const blockHeight = band.vertical + edge + h + edge + below;
    const x = box.x + (box.width - blockWidth) / 2 + left + edge;
    // Pages centre the maze in the room below the heading; thumbnails sit under their label.
    const blockTop = thumbnail || compact ? top - dy : top - (top - box.y - blockHeight) / 2;
    maze = { x, y: blockTop - band.vertical - edge - h, width: w, height: h };
    block = { x: x - edge - left, y: blockTop - blockHeight, width: blockWidth, height: blockHeight };
  }
  return {
    ok: true,
    layout: { style, heading: lowerHeading(heading, dy), markers, cell, wall: clamp(cell, style.wall), pathWidth: clamp(cell, style.path), maze, block, bounds: box },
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
  const { title, puzzleNumber, mode, difficultyLabel } = spec;
  const heading = puzzleHeading({ mode, ...(title !== undefined && { title }), ...(puzzleNumber !== undefined && { puzzleNumber }), ...(difficultyLabel && { label: difficultyLabel }) });
  return layout(style, box, spec, heading, inToPt(spec.minCellSizeIn), { compact: spec.compact ?? false });
}

/** Maze thumbnails have no letters, so `largePrintAnswers` changes nothing. */
export function fitMazeThumbnail(box: Box, spec: MazeSpec, { label, largePrint = false }: ThumbnailOptions): MazeFit {
  const style = largePrint ? MAZE_STYLES.thumbnailLargePrint : MAZE_STYLES.thumbnail;
  return layout(style, box, spec, label, inToPt(style.minCellIn), { thumbnail: true });
}


export interface MazeMarker {
  /** The arrow's shaft, from its tail to the base of its head, and its width. */
  shaft: { from: Point; to: Point; width: number };
  /** The filled arrowhead: tip, then the two corners of its base. */
  head: [Point, Point, Point];
  /** "Start" or "Finish": left end of its baseline. */
  label: { text: string; x: number; y: number; font: PdfFontId; size: number };
}

/**
 * Everything a laid-out maze draws, in PDF points (y up) and drawing order: heading,
 * the solution path (answer mode), walls, then each marker (entrance first). The PDF
 * renderer and the web preview both draw from this, so they can't disagree.
 */
export interface MazeDrawing {
  heading: HeadingLayout | null;
  /**
   * Through the openings and cell centres, turns only; null on the puzzle page. A circular
   * maze's bends round the rings: `commands`, with no points.
   */
  path: { points: Point[]; width: number; commands?: PathCommand[] } | null;
  /** A circular maze's walls along the circles, as one path of Béziers; absent otherwise. */
  arcs?: PathCommand[];
  walls: { from: Point; to: Point }[];
  wallWidth: number;
  /** Square caps close a square maze's corners; hexagons' walls meet at 120°, so theirs are round. */
  wallCap: 'square' | 'round';
  /** Empty for thumbnails. */
  markers: MazeMarker[];
}

/** The drawing of a laid-out maze (from fitMaze, fitMazeThumbnail or a sheet, with its exit side known). */
export function mazeDrawing(fit: MazeLayout, maze: MazeResult, mode: PuzzleMode): MazeDrawing {
  const { style, heading, cell, wall, pathWidth, bounds: box } = fit;
  const m = fit.maze;
  if (!m) throw new Error('This maze layout has no position yet: lay it out with the exit side.');

  const at = (x: number, y: number): Point => ({ x: m.x + x * cell, y: m.y + m.height - y * cell });
  const hex = maze.settings?.cellStyle === 'hex';
  const circle = maze.settings?.cellStyle === 'circle' ? circleGeometry(maze.rows, m, cell) : null;
  const centre = (i: number) => {
    if (circle) return circle.centre(i);
    if (!hex) return at((i % maze.cols) + 0.5, Math.floor(i / maze.cols) + 0.5);
    const c = hexCentre(i, maze.cols);
    return at(c.x, c.y);
  };
  /** Midpoint of a cell's side, on the wall line. */
  const opening = ({ cell: i, side, face }: MazeOpening): Point => {
    if (circle) return circle.gate(i);
    const c = centre(i);
    if (face) return { x: c.x + HEX_MIDPOINTS[face].x * cell, y: c.y - HEX_MIDPOINTS[face].y * cell };
    const d = OUTWARD[side];
    return { x: c.x + (d.x * cell) / 2, y: c.y + (d.y * cell) / 2 };
  };

  /** The way an opening faces: a circular maze's points away from the centre. */
  const facing = (hole: MazeOpening): Point => (circle ? circle.outward(hole.cell) : OUTWARD[hole.side]);

  let path: MazeDrawing['path'] = null;
  if (mode === 'answer' && circle) {
    path = { points: [], width: pathWidth, commands: circle.route(maze.solutionPath) };
  } else if (mode === 'answer') {
    const [entrance, exit] = maze.openings;
    const points = [opening(entrance), ...maze.solutionPath.map(centre), opening(exit)];
    // Keep only the turns: collinear points add nothing.
    const turns = points.filter((p, k) => {
      const a = points[k - 1];
      const b = points[k + 1];
      return !a || !b || Math.abs((p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x)) > 1e-9;
    });
    path = { points: turns, width: pathWidth };
  }

  const rings = circle ? toCircleWalls(maze) : null;
  const walls = rings
    ? rings.lines.map((s) => ({ from: circle!.at(s.from, s.angle), to: circle!.at(s.to, s.angle) }))
    : (hex ? toHexWallSegments(maze) : toWallSegments(maze)).map((s) => ({ from: at(s.x1, s.y1), to: at(s.x2, s.y2) }));
  const arcs = rings?.arcs.flatMap((a) => [{ op: 'M' as const, ...circle!.at(a.r, a.from) }, ...circle!.arc(a.r, a.from, a.to)]);

  const markers: MazeMarker[] = [];
  const { labelSize, arrow } = fit.markers;
  if (labelSize) {
    const edge = edgeOf(style);
    const font = fontMetrics(style.fonts.label);
    const { length, headLength, headWidth, shaft, clear, gap } = arrow;
    const labels: Box[] = [];
    maze.openings.forEach((hole, k) => {
      const p = opening(hole);
      const d = facing(hole);
      const near = { x: p.x + d.x * (edge + clear), y: p.y + d.y * (edge + clear) };
      const far = { x: near.x + d.x * length, y: near.y + d.y * length };
      // The entrance arrow points in, the exit arrow points out.
      const [tail, tip] = k === 0 ? [far, near] : [near, far];
      const u = { x: (tip.x - tail.x) / length, y: (tip.y - tail.y) / length };
      const base = { x: tip.x - u.x * headLength, y: tip.y - u.y * headLength };
      const n = { x: -u.y * (headWidth / 2), y: u.x * (headWidth / 2) };

      const text = k === 0 ? LABELS.start : LABELS.finish;
      const w = measureText(font, text, labelSize);
      const tall = (font.ascent - font.descent) * labelSize;
      let x: number;
      let y: number;
      if (circle) {
        // Past the arrow's end, the whole label beyond it whatever the angle.
        const past = gap + (Math.abs(d.x) * w + Math.abs(d.y) * tall) / 2;
        const middle = { x: far.x + d.x * past, y: far.y + d.y * past };
        x = Math.min(Math.max(middle.x - w / 2, box.x), box.x + box.width - w);
        y = Math.min(Math.max(middle.y - tall / 2, box.y), box.y + box.height - tall) - font.descent * labelSize;
      } else if (d.x === 0) {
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
      markers.push({
        shaft: { from: tail, to: base, width: shaft },
        head: [tip, { x: base.x + n.x, y: base.y + n.y }, { x: base.x - n.x, y: base.y - n.y }],
        label: { text, x, y, font: style.fonts.label, size: labelSize },
      });
    });
  }
  return { heading, path, ...(arcs && { arcs }), walls, wallWidth: wall, wallCap: hex || circle ? 'round' : 'square', markers };
}

const QUARTER = Math.PI / 2;

/** Where a circular maze's cells, openings and arcs go in its box (y up): `depth` is one ring. */
function circleGeometry(rings: number, box: Box, depth: number) {
  const cells = circleCells(rings);
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const at = (r: number, angle: number): Point => ({ x: middle.x + r * depth * Math.sin(angle), y: middle.y + r * depth * Math.cos(angle) });
  const angle = (i: number) => ((cells[i]!.index + 0.5) / cells[i]!.count) * 2 * Math.PI;
  const mid = (i: number) => (cells[i]!.ring === 0 ? 0 : cells[i]!.ring + 0.5);
  /** Béziers along the circle of radius `r` from `from` to `to`, either way, cut at each quarter turn so their control points stay inside the circle's box. */
  const arc = (r: number, from: number, to: number): PathCommand[] => {
    const stops = [from];
    const way = Math.sign(to - from);
    for (let q = way > 0 ? Math.floor(from / QUARTER) + 1 : Math.ceil(from / QUARTER) - 1; way * (to - q * QUARTER) > 1e-9; q += way) {
      if (way * (q * QUARTER - from) > 1e-9) stops.push(q * QUARTER);
    }
    stops.push(to);
    return stops.slice(1).map((b, i): PathCommand => {
      const a = stops[i]!;
      const k = (4 / 3) * Math.tan((b - a) / 4) * r * depth;
      const p = at(r, a);
      const q = at(r, b);
      return { op: 'C', x1: p.x + k * Math.cos(a), y1: p.y - k * Math.sin(a), x2: q.x - k * Math.cos(b), y2: q.y + k * Math.sin(b), x: q.x, y: q.y };
    });
  };
  /** From the Start's gap through each cell's middle to the Finish's: round a ring at its middle, then straight across. */
  const route = (solution: readonly number[]): PathCommand[] => {
    const first = solution[0]!;
    const commands: PathCommand[] = [{ op: 'M', ...at(rings, angle(first)) }, { op: 'L', ...at(mid(first), angle(first)) }];
    let now = angle(first);
    /** Along ring `r` to angle `to`, the short way round. */
    const turn = (r: number, to: number) => {
      const by = Math.atan2(Math.sin(to - now), Math.cos(to - now));
      if (r > 0 && Math.abs(by) > 1e-9) commands.push(...arc(r, now, now + by));
      now = to;
    };
    solution.slice(1).forEach((i, k) => {
      const a = solution[k]!;
      const [from, to] = [cells[a]!.ring, cells[i]!.ring];
      if (from === to) return turn(mid(a), angle(i));
      if (to > from) {
        // Outwards: round to the child's angle inside this cell, then out into it.
        if (from === 0) now = angle(i);
        else turn(mid(a), angle(i));
        commands.push({ op: 'L', ...at(mid(i), now) });
      } else {
        commands.push({ op: 'L', ...at(mid(i), now) });
        turn(mid(i), angle(i));
      }
    });
    commands.push({ op: 'L', ...at(rings, angle(solution.at(-1)!)) });
    return commands;
  };
  return {
    at,
    arc,
    route,
    centre: (i: number) => at(mid(i), angle(i)),
    gate: (i: number) => at(rings, angle(i)),
    outward: (i: number): Point => ({ x: Math.sin(angle(i)), y: Math.cos(angle(i)) }),
  };
}

/** Draws a laid-out maze (from fitMaze, fitMazeThumbnail or a sheet, with its exit side known). */
export function renderMaze(page: DrawSurface, fit: MazeLayout, maze: MazeResult, mode: PuzzleMode): void {
  const { heading, path, arcs, walls, wallWidth, wallCap, markers } = mazeDrawing(fit, maze, mode);
  if (heading) page.text(heading.text, { x: heading.x, y: heading.baseline, font: heading.font, size: heading.size });
  if (path?.commands) page.path(path.commands, { stroke: { width: path.width, shade: ANSWER_SHADE } }, { role: 'answer', cap: 'round' });
  else if (path) page.polyline(path.points, { width: path.width, shade: ANSWER_SHADE }, { role: 'answer', cap: 'round' });
  if (arcs) page.path(arcs, { stroke: { width: wallWidth } }, { cap: wallCap });
  for (const s of walls) page.line(s.from, s.to, { width: wallWidth }, { cap: wallCap });
  for (const { shaft, head, label } of markers) {
    page.line(shaft.from, shaft.to, { width: shaft.width });
    const [tip, a, b] = head;
    page.path(
      [
        { op: 'M', ...tip },
        { op: 'L', ...a },
        { op: 'L', ...b },
        { op: 'Z' },
      ],
      { fill: 1 },
      { join: 'miter' },
    );
    page.text(label.text, { x: label.x, y: label.y, font: label.font, size: label.size });
  }
}

/**
 * Draws a maze into `box`: heading, walls, Start and Finish markers, and in answer mode
 * the solution path in the answer shade. Returns fitMaze's answer; draws nothing when it
 * doesn't fit.
 */
export function drawMaze(page: DrawSurface, box: Box, maze: MazeResult, options: MazeDrawOptions): MazeFit {
  const fit = fitMaze(box, { ...mazeSpec(maze), ...options });
  if (fit.ok) renderMaze(page, fit.layout, maze, options.mode);
  return fit;
}

/** A compact solution: walls, the grey path and a label; no Start/Finish markers. */
export function drawMazeThumbnail(page: DrawSurface, box: Box, maze: MazeResult, options: ThumbnailOptions): MazeFit {
  const fit = fitMazeThumbnail(box, mazeSpec(maze), options);
  if (fit.ok) renderMaze(page, fit.layout, maze, 'answer');
  return fit;
}
