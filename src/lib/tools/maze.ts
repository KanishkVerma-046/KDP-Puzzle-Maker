import { withUnit } from '@lib/kdp';
import { creditDefault, fitMazeSheet, printableLayout, SHEET_COUNTS, type PrintablePageSize, type SheetCount } from '@lib/pdf/fit';
import { characterProblem, printedTitle } from '@lib/printable-text';
import type { MazeAlgorithm, MazeAudience, MazeCellStyle, MazeDifficulty, MazeEndpoints, MazeOpening, MazeResult } from '@lib/puzzles';
// Leaf modules, not the @lib/puzzles barrel: the engine stays out of the page bundle.
import { circleCells } from '@lib/puzzles/maze/circle';
import { MAX_MAZE_SIZE, MAZE_ALGORITHMS, MAZE_ENDPOINTS, MIN_CIRCLE_RINGS } from '@lib/puzzles/maze/limits';
import { MAZE_MIN_CELL_IN, mazePresetFor, mazePresets, mazeRings } from '@lib/puzzles/maze/presets';
import { MAZE_SHAPE_MIN, mazeShapeProblem } from '@lib/puzzles/maze/shape';
import { isShapeId, type ShapeId } from '@lib/puzzles/wordsearch/shapes';
import type { JobItem } from '@lib/workers';
import { isPageSize, onOff, pageSizeLabel, pageSizeOptions, parseSeed, slugify } from './generator';

/*
 * The maze maker (/maze-generator) as pure functions: settings and their URL form, the
 * sizes and mazes-per-page counts the PDF fit check allows, the worker job, and the words
 * the page shows (levels, algorithms, where Start and Finish are, each maze's facts). The
 * island state lives in src/components/tools/maze/state.ts.
 */

export interface MazeMakerSettings {
  title: string;
  /** Sets the smallest printed square (MAZE_MIN_CELL_IN) and so the Start and Finish label sizes. */
  audience: MazeAudience;
  difficulty: MazeDifficulty;
  cols: number;
  rows: number;
  algorithm: MazeAlgorithm;
  endpoints: MazeEndpoints;
  /** Only the squares inside this shape; absent, the whole rectangle. */
  shape?: ShapeId;
  /** Hexagonal cells or circular rings; absent, squares. */
  cellStyle?: MazeCellStyle;
  /** A circular maze's size; only with 'circle' (cols and rows then keep the squares' size). */
  rings?: number;
  /** Mazes on the page: 1, 2, 4 or 6 (limited by the page size and audience). */
  perPage: SheetCount;
  pageSize: PrintablePageSize;
  answerPage: boolean;
  /** The credit line; null follows the page size (on for Letter and A4, off for KDP trims). */
  credit: boolean | null;
  /** The job's seed: maze N is seeded `deriveSeed(seed, 'puzzle-N')`, like a book item. */
  seed: number;
}

/** Title length, and the smallest maze offered (columns and rows). */
export const MAZE_LIMITS = { titleMax: 60, minSize: 5 } as const;
export const MAZE_AUDIENCES = ['kids', 'adults'] as const satisfies readonly MazeAudience[];
export const MAZE_LEVELS = ['easy', 'medium', 'hard'] as const satisfies readonly MazeDifficulty[];
export const PER_PAGE_COUNTS = SHEET_COUNTS;
export { MAZE_ALGORITHMS, MAZE_ENDPOINTS };

export type MazeSize = { cols: number; rows: number };

export const levelLabel = (difficulty: MazeDifficulty): string => difficulty[0]!.toUpperCase() + difficulty.slice(1);

/** One plain line per level. */
export const LEVEL_DESCRIPTIONS: Record<MazeDifficulty, string> = {
  easy: 'Small maze with long, winding paths.',
  medium: 'More squares, with paths that branch evenly.',
  hard: 'Large and dense. The Finish is as far from the Start as the paths go.',
};

/** What a maze of this cell style is counted in. */
export const cellsWord = (cellStyle: MazeCellStyle | undefined): string => (cellStyle === 'circle' ? 'cells' : cellStyle ? 'hexagons' : 'squares');

export const CELL_STYLE_OPTIONS = [
  { value: '', label: 'Square' },
  { value: 'hex', label: 'Hexagon' },
  { value: 'circle', label: 'Circular (rings)' },
] as const;

/** Under the cell choice: what the other cells change, with the audience's narrowest passage. */
export const cellStyleHint = (cellStyle: MazeCellStyle | undefined, audience: MazeAudience): string =>
  cellStyle === 'circle'
    ? `Rings round a centre, cut by walls, with more cells in the outer rings. Paths are at least ${withUnit(MAZE_MIN_CELL_IN[audience], 'in')} wide. Its size is the number of rings.`
    : cellStyle
      ? `Six-sided cells in offset rows. The openings between them are at least ${withUnit(MAZE_MIN_CELL_IN[audience], 'in')}, so fewer cells fit than with squares.`
      : 'Hexagon cells give each step up to six ways to go.';

/** A level's line, in the cell's own word. */
export const levelDescription = (difficulty: MazeDifficulty, cellStyle: MazeCellStyle | undefined): string =>
  cellStyle === 'circle' && difficulty === 'hard'
    ? 'Large and dense. The Finish is far along the paths, in the lower half of the circle.'
    : cellStyle
      ? LEVEL_DESCRIPTIONS[difficulty].replace('squares', 'cells')
      : LEVEL_DESCRIPTIONS[difficulty];

/** A maze's size as the fit check and the engine read it: a circular maze's is its rings, both ways. */
export const mazeSizeOf = (s: { cols: number; rows: number; cellStyle?: MazeCellStyle | undefined; rings?: number | undefined }): MazeSize =>
  s.cellStyle === 'circle' ? { cols: s.rings!, rows: s.rings! } : { cols: s.cols, rows: s.rows };

/** The smallest size offered: columns and rows, or rings. */
export const minSizeOf = (cellStyle: MazeCellStyle | undefined): number => (cellStyle === 'circle' ? MIN_CIRCLE_RINGS : MAZE_LIMITS.minSize);

/** A cell style chosen: '' is squares. Rings start at the level's count; other cells drop them. */
export function withCellStyle(s: MazeMakerSettings, style: string): MazeMakerSettings {
  const { cellStyle: _, rings: __, ...rest } = s;
  if (style === 'hex') return { ...rest, cellStyle: style };
  return style === 'circle' ? { ...rest, cellStyle: style, rings: mazeRings[s.audience][s.difficulty] } : rest;
}

export const AUDIENCE_LABELS: Record<MazeAudience, { label: string; possessive: string }> = {
  kids: { label: 'Kids', possessive: 'kids’' },
  adults: { label: 'Adults', possessive: 'adults’' },
};

export const ALGORITHM_LABELS: Record<MazeAlgorithm, { label: string; hint: string }> = {
  backtracker: { label: 'Long winding paths', hint: 'Few dead ends; the path wanders a long way.' },
  wilson: { label: 'Evenly mixed', hint: 'Long and short branches in even measure.' },
  prim: { label: 'Many short branches', hint: 'Lots of short dead ends just off the path.' },
};

export const ENDPOINT_LABELS: Record<MazeEndpoints, { label: string; hint: string }> = {
  corners: { label: 'Corners', hint: 'Start at the top left, Finish at the bottom right.' },
  farthest: { label: 'Farthest', hint: 'Start at the top left, Finish at the edge square farthest along the paths.' },
};

/** A circle has no corners. */
export const endpointLabel = (endpoints: MazeEndpoints, cellStyle: MazeCellStyle | undefined): string =>
  cellStyle === 'circle' && endpoints === 'corners' ? 'Top and bottom' : ENDPOINT_LABELS[endpoints].label;

/** Where Start and Finish are, under each choice; a shape's are on its own edge. */
export function endpointHint(endpoints: MazeEndpoints, shape: ShapeId | undefined, cellStyle?: MazeCellStyle): string {
  if (cellStyle === 'circle') {
    return endpoints === 'corners'
      ? 'Start at the top, Finish at the bottom.'
      : 'Start at the top, Finish on the outer circle of the lower half, as far along the paths as that goes.';
  }
  if (!shape) return cellStyle ? ENDPOINT_LABELS[endpoints].hint.replace('edge square', 'edge hexagon') : ENDPOINT_LABELS[endpoints].hint;
  return endpoints === 'corners'
    ? 'Start at the top of the shape, Finish on its bottom row.'
    : 'Start at the top of the shape, Finish at the square farthest along the paths where the shape reaches an edge of the maze.';
}

/** The middle of the audience's size range for a level, kept within `limit` and the smallest size. */
export function presetSize(audience: MazeAudience, difficulty: MazeDifficulty, limit: MazeSize | null): MazeSize {
  const { cols, rows } = mazePresetFor(audience, difficulty);
  const mid = { cols: Math.round((cols.min + cols.max) / 2), rows: Math.round((rows.min + rows.max) / 2) };
  return limit ? clampSize(mid, limit) : mid;
}

/** A size within `limit` and no smaller than MAZE_LIMITS.minSize. */
export const clampSize = ({ cols, rows }: MazeSize, limit: MazeSize): MazeSize => ({
  cols: Math.max(MAZE_LIMITS.minSize, Math.min(cols, limit.cols)),
  rows: Math.max(MAZE_LIMITS.minSize, Math.min(rows, limit.rows)),
});

const EASY = mazePresets.easy;

export const MAZE_DEFAULTS: MazeMakerSettings = {
  title: 'Maze',
  audience: 'kids',
  difficulty: 'easy',
  ...presetSize('kids', 'easy', null),
  algorithm: EASY.algorithm,
  endpoints: EASY.endpoints,
  perPage: 1,
  pageSize: 'letter',
  answerPage: true,
  credit: null,
  seed: 2026,
};

const SIZE = /^(\d{1,3})x(\d{1,3})$/;

/** Reads settings from a query string; unknown or invalid values fall back one by one. */
export function parseMazeSearch(search: string): MazeMakerSettings {
  const params = new URLSearchParams(search);
  const d = MAZE_DEFAULTS;
  const pick = <T extends string>(value: string | null, options: readonly T[]): T | null => (options.includes(value as T) ? (value as T) : null);
  const audience = pick(params.get('aud'), MAZE_AUDIENCES) ?? d.audience;
  const difficulty = pick(params.get('level'), MAZE_LEVELS) ?? d.difficulty;
  const preset = mazePresets[difficulty];
  const size = SIZE.exec(params.get('size') ?? '');
  const inRange = (n: number) => n >= MAZE_LIMITS.minSize && n <= MAX_MAZE_SIZE;
  const parsedSize = size && inRange(Number(size[1])) && inRange(Number(size[2])) ? { cols: Number(size[1]), rows: Number(size[2]) } : presetSize(audience, difficulty, null);
  const per = params.get('per') ?? '';
  const title = params.get('title');
  const page = params.get('page') ?? '';
  const shape = params.get('shape');
  const cells = params.get('cells');
  const rings = Number(params.get('rings'));
  return {
    title: title === null ? d.title : title.slice(0, MAZE_LIMITS.titleMax),
    audience,
    difficulty,
    ...parsedSize,
    algorithm: pick(params.get('algo'), MAZE_ALGORITHMS) ?? preset.algorithm,
    endpoints: pick(params.get('ends'), MAZE_ENDPOINTS) ?? preset.endpoints,
    ...(isShapeId(shape) && { shape }),
    ...(cells === 'hex' && { cellStyle: 'hex' as const }),
    ...(cells === 'circle' && {
      cellStyle: 'circle' as const,
      rings: Number.isInteger(rings) && rings >= MIN_CIRCLE_RINGS && rings <= MAX_MAZE_SIZE ? rings : mazeRings[audience][difficulty],
    }),
    perPage: /^\d$/.test(per) && (PER_PAGE_COUNTS as readonly number[]).includes(Number(per)) ? (Number(per) as SheetCount) : d.perPage,
    pageSize: isPageSize(page) ? page : d.pageSize,
    answerPage: onOff(params.get('answers')) ?? d.answerPage,
    credit: onOff(params.get('credit')),
    seed: parseSeed(params.get('seed') ?? '') ?? d.seed,
  };
}

/** The query string for the settings: what differs from the defaults (and the level's preset), seed always; never typed text. */
export function mazeSearch(s: MazeMakerSettings): string {
  const d = MAZE_DEFAULTS;
  const preset = mazePresets[s.difficulty];
  const size = presetSize(s.audience, s.difficulty, null);
  const params = new URLSearchParams();
  if (s.audience !== d.audience) params.set('aud', s.audience);
  if (s.difficulty !== d.difficulty) params.set('level', s.difficulty);
  if (s.cols !== size.cols || s.rows !== size.rows) params.set('size', `${s.cols}x${s.rows}`);
  if (s.algorithm !== preset.algorithm) params.set('algo', s.algorithm);
  if (s.endpoints !== preset.endpoints) params.set('ends', s.endpoints);
  if (s.shape) params.set('shape', s.shape);
  if (s.cellStyle) params.set('cells', s.cellStyle);
  if (s.cellStyle === 'circle' && s.rings !== mazeRings[s.audience][s.difficulty]) params.set('rings', String(s.rings));
  if (s.perPage !== d.perPage) params.set('per', String(s.perPage));
  if (s.pageSize !== d.pageSize) params.set('page', s.pageSize);
  if (!s.answerPage) params.set('answers', 'off');
  if (s.credit !== null) params.set('credit', s.credit ? 'on' : 'off');
  params.set('seed', String(s.seed));
  return `?${params}`;
}

type PageSpec = Pick<MazeMakerSettings, 'pageSize' | 'audience' | 'title' | 'difficulty' | 'endpoints' | 'answerPage' | 'credit' | 'cellStyle'>;

const pages = (spec: PageSpec) => (spec.answerPage ? (['puzzle', 'answer'] as const) : (['puzzle'] as const));

/** The fit check for each page of a sheet of `count` mazes of `size` (any size: only `largest` when it's a probe). */
function sheetFits(spec: PageSpec, count: SheetCount, size: MazeSize) {
  const credit = spec.credit ?? creditDefault(spec.pageSize);
  const title = printedTitle(spec.title, false);
  return pages(spec).map((mode) => {
    const { box } = printableLayout(spec.pageSize, { page: mode === 'answer' ? 2 : 1, credit, largePrint: false });
    return fitMazeSheet(box, {
      count,
      mode,
      spec: { ...size, endpoints: spec.endpoints, ...(spec.cellStyle && { cellStyle: spec.cellStyle }) },
      minCellSizeIn: MAZE_MIN_CELL_IN[spec.audience],
      difficultyLabel: levelLabel(spec.difficulty),
      ...(title && { title }),
    });
  });
}

/** The largest maze each of `count` mazes can be on both pages, or null when not even the smallest size fits. */
export function sizeLimit(spec: PageSpec, count: SheetCount): MazeSize | null {
  const min = minSizeOf(spec.cellStyle);
  let limit: MazeSize = { cols: MAX_MAZE_SIZE, rows: MAX_MAZE_SIZE };
  for (const fit of sheetFits(spec, count, { cols: min, rows: min })) {
    if (!fit.largest) return null;
    limit = { cols: Math.min(limit.cols, fit.largest.cols), rows: Math.min(limit.rows, fit.largest.rows) };
  }
  return limit.cols >= min && limit.rows >= min ? limit : null;
}

/** The mazes-per-page counts both pages can hold at the smallest size or more. */
export const perPageAllowed = (spec: PageSpec): SheetCount[] => PER_PAGE_COUNTS.filter((n) => sizeLimit(spec, n) !== null);

/** Why the count stops where it does, or null when all fit. */
export function perPageNote(spec: PageSpec, allowed: readonly SheetCount[]): string | null {
  const most = allowed.at(-1);
  if (allowed.length === PER_PAGE_COUNTS.length || most === undefined) return null;
  const who = AUDIENCE_LABELS[spec.audience];
  return `${who.label}’ mazes on ${pageSizeLabel(spec.pageSize)} fit up to ${most} per page; more would make the ${spec.cellStyle === 'circle' ? 'paths narrower' : spec.cellStyle ? 'openings between hexagons smaller' : 'squares smaller'} than ${withUnit(MAZE_MIN_CELL_IN[spec.audience], 'in')}.`;
}

/** The count to use: the one asked for, or the largest allowed below it. */
export function clampPerPage(perPage: SheetCount, allowed: readonly SheetCount[]): SheetCount {
  if (allowed.includes(perPage)) return perPage;
  return [...allowed].reverse().find((n) => n < perPage) ?? allowed[0] ?? 1;
}

/** The limit under the size controls, with its reason. */
export function sizeNote(spec: PageSpec & Pick<MazeMakerSettings, 'perPage'>, limit: MazeSize): string {
  if (spec.cellStyle === 'circle') {
    return `Up to ${limit.rows} rings on ${pageSizeLabel(spec.pageSize)}, ${spec.perPage} per page, with ${AUDIENCE_LABELS[spec.audience].possessive} paths at least ${withUnit(MAZE_MIN_CELL_IN[spec.audience], 'in')} wide.`;
  }
  return `Up to ${limit.cols} × ${limit.rows} ${cellsWord(spec.cellStyle)} on ${pageSizeLabel(spec.pageSize)}, ${spec.perPage} per page, with ${AUDIENCE_LABELS[spec.audience].possessive} ${spec.cellStyle ? 'openings' : 'squares'} at least ${withUnit(MAZE_MIN_CELL_IN[spec.audience], 'in')}.`;
}

/** What a size needs before `shape` can be drawn in it, or null when it can. */
export function shapeSizeProblem(shape: ShapeId, { cols, rows }: MazeSize): string | null {
  const problem = mazeShapeProblem(shape, cols, rows);
  if (!problem) return null;
  if (problem === 'small') return `The ${shape} shape needs at least ${MAZE_SHAPE_MIN[shape]} × ${MAZE_SHAPE_MIN[shape]} squares. Choose a larger size, or the rectangle.`;
  return `A ${cols} × ${rows} maze is too stretched to show the ${shape} shape: neither side may be more than one and a half times the other. Change the size, or choose the rectangle.`;
}

/** Changes that would each, on their own, make room for the shape on the page. */
export interface ShapeFixes {
  fewerPerPage: boolean;
  /** A larger page (maker) or trim size (book). */
  largerPage: boolean;
  adults: boolean;
}

/** “a, b or c”. */
const either = (items: readonly string[]) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} or ${items.at(-1)}` : items.join(''));

/**
 * Why `shape` can't be drawn in this size where the page holds at most `limit`, or null.
 * It only suggests what can be done: another size where the page holds the shape, else
 * the changes `fixes` says would make room (`page`: what a larger one is called).
 */
export function shapeRefusal(
  { shape, cols, rows, perPage }: { shape: ShapeId; cols: number; rows: number; perPage: number },
  limit: MazeSize,
  fixes: () => ShapeFixes,
  page = 'page',
): string | null {
  const min = MAZE_SHAPE_MIN[shape];
  const most = `This page holds at most ${limit.cols} × ${limit.rows} squares at ${perPage} per page`;
  if (Math.min(limit.cols, limit.rows) < min) {
    const { fewerPerPage, largerPage, adults } = fixes();
    const changes = [fewerPerPage && 'fewer mazes per page', largerPage && `a larger ${page}`, adults && 'Adults', 'the rectangle'].filter((c): c is string => c !== false);
    return `${most}, and the ${shape} shape needs at least ${min} × ${min}. Choose ${either(changes)}.`;
  }
  // What fits of this size: if the page's limit is what spoils the shape, say so.
  const within = clampSize({ cols, rows }, limit);
  if ((within.cols < cols || within.rows < rows) && mazeShapeProblem(shape, within.cols, within.rows)) {
    return `${most}, and this size of the ${shape} shape doesn’t fit it. Choose a size within that, at least ${min} × ${min} and neither side more than one and a half times the other, or the rectangle.`;
  }
  return shapeSizeProblem(shape, { cols, rows });
}

/** Why hexagons or rings and a shape can't both be chosen. */
export const cellShapeRefusal = (cellStyle: MazeCellStyle): string =>
  `${cellStyle === 'circle' ? 'Circular mazes' : 'Hexagon cells'} can’t be used with a maze shape. Choose the Rectangle shape, or square cells.`;

const CHANGE_KEYS = ['fewerPerPage', 'largerPage', 'adults'] as const;
export type CellChange = (typeof CHANGE_KEYS)[number];

/** Changes that would each, on their own, make room for a hexagon or circular maze of the size chosen. */
export interface CellFixes extends ShapeFixes {
  squares: boolean;
  /** Whether these changes, made together, leave room for some size. */
  together: (changes: readonly CellChange[]) => boolean;
}

/**
 * Changes to try together where no single one makes room, fewest first, each set in the order
 * they can be made: every mazes-per-page count stays disabled until the page or audience changes.
 */
const TOGETHER: readonly (readonly CellChange[])[] = [['largerPage', 'fewerPerPage'], ['adults', 'fewerPerPage'], ['adults', 'largerPage'], ['adults', 'largerPage', 'fewerPerPage']];

/**
 * Why a hexagon or circular maze of this size can't go where the page holds at most `limit`
 * (null: not even the smallest), or null. Only changes that work are suggested; `page` is
 * what a larger one is called.
 */
export function cellRefusal(
  { cellStyle, cols, rows, perPage, audience }: { cellStyle: MazeCellStyle; cols: number; rows: number; perPage: number; audience: MazeAudience },
  limit: MazeSize | null,
  fixes: (holdingSize: boolean) => CellFixes,
  page = 'page',
): string | null {
  if (limit && cols <= limit.cols && rows <= limit.rows) return null;
  // Changes that clear it by themselves; where nothing fits and none does, ones that make room.
  let found = fixes(true);
  const single = () => found.fewerPerPage || found.largerPage || found.adults || found.squares;
  const thenSize = limit === null && !single();
  if (thenSize) found = fixes(false);
  const names: Record<CellChange, string> = { fewerPerPage: 'fewer mazes per page', largerPage: `a larger ${page}`, adults: 'Adults' };
  const changes = [limit !== null && 'a size within that', ...CHANGE_KEYS.map((key) => found[key] && names[key]), found.squares && 'square cells'].filter((c): c is string => c !== false);
  const circle = cellStyle === 'circle';
  const narrow = `${circle ? 'with paths' : 'with openings'} at least ${withUnit(MAZE_MIN_CELL_IN[audience], 'in')}${circle ? ' wide' : ''}`;
  const why = limit
    ? `This page holds at most ${circle ? `${limit.rows} rings` : `${limit.cols} × ${limit.rows} hexagons`} at ${perPage} per page, ${narrow}.`
    : `Not even the smallest ${circle ? 'circular' : 'hexagon'} maze fits this page at ${perPage} per page, ${narrow}.`;
  if (changes.length > 0) return `${why} Choose ${either(changes)}${thenSize ? ', then a size that fits' : ''}.`;
  const pair = TOGETHER.find((set) => found.together(set));
  const all = pair ? pair.map((key) => names[key]) : ['square cells'];
  const both = all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : all[0];
  return `${why} Choose ${both}, then a size that fits.`;
}

/** Why these cells can't be used with these settings, or null. Neither size nor count is changed for them. */
export function cellError(s: MazeMakerSettings, limit: MazeSize | null): string | null {
  const { cellStyle } = s;
  if (!cellStyle) return null;
  if (s.shape) return cellShapeRefusal(cellStyle);
  const area = (pageSize: MazeMakerSettings['pageSize']) => {
    const { width, height } = printableLayout(pageSize, { page: 1, credit: false, largePrint: false }).size;
    return width * height;
  };
  const size = mazeSizeOf(s);
  const fewer = PER_PAGE_COUNTS.filter((perPage) => perPage < s.perPage);
  const larger = pageSizeOptions()
    .flatMap((o) => ('options' in o ? o.options : [o]))
    .map((o) => o.value)
    .filter((value): value is MazeMakerSettings['pageSize'] => isPageSize(value) && area(value) > area(s.pageSize));
  return cellRefusal({ cellStyle, ...size, perPage: s.perPage, audience: s.audience }, limit, (holdingSize) => {
    const holds = (next: MazeMakerSettings) => {
      const room = sizeLimit(next, next.perPage);
      return room !== null && (!holdingSize || (size.cols <= room.cols && size.rows <= room.rows));
    };
    const together = (changes: readonly CellChange[]) => {
      if (changes.includes('adults') && s.audience !== 'kids') return false;
      const next = changes.includes('adults') ? { ...s, audience: 'adults' as const } : s;
      const counts = changes.includes('fewerPerPage') ? fewer : [s.perPage];
      const pages = changes.includes('largerPage') ? larger : [s.pageSize];
      return counts.some((perPage) => pages.some((pageSize) => holds({ ...next, perPage, pageSize })));
    };
    const { cellStyle: _, rings: __, ...square } = s;
    // Square cells would shrink a size they can't hold, so they must hold this one.
    const squares = sizeLimit(square, s.perPage);
    return {
      fewerPerPage: together(['fewerPerPage']),
      largerPage: together(['largerPage']),
      adults: together(['adults']),
      squares: squares !== null && s.cols <= squares.cols && s.rows <= squares.rows,
      together,
    };
  });
}

/**
 * Why the chosen shape can't be drawn with these settings (`limit`: the largest maze each
 * place on the page holds), or null. The size is never changed to suit a shape.
 */
export function shapeError(s: MazeMakerSettings, limit: MazeSize | null): string | null {
  const { shape } = s;
  // With other cells, cellError says what to change.
  if (!shape || s.cellStyle || limit === null) return null;
  const holds = (patch: Partial<MazeMakerSettings>) => {
    const next = { ...s, ...patch };
    const room = sizeLimit(next, next.perPage);
    return room !== null && Math.min(room.cols, room.rows) >= MAZE_SHAPE_MIN[shape];
  };
  return shapeRefusal({ ...s, shape }, limit, () => ({
    fewerPerPage: PER_PAGE_COUNTS.some((perPage) => perPage < s.perPage && holds({ perPage })),
    largerPage: pageSizeOptions()
      .flatMap((o) => ('options' in o ? o.options : [o]))
      .some((o) => isPageSize(o.value) && holds({ pageSize: o.value })),
    adults: s.audience === 'kids' && holds({ audience: 'adults' }),
  }));
}

/** A problem with the title on this page (too long for the heading), or null. */
export function titleProblem(spec: PageSpec): string | null {
  if (!spec.title) return null;
  const characters = characterProblem('The title', spec.title, false);
  if (characters) return characters;
  const tooLong = sheetFits({ ...spec, answerPage: true }, 1, { cols: MAZE_LIMITS.minSize, rows: MAZE_LIMITS.minSize }).some(
    (fit) => !fit.ok && fit.error.startsWith('The heading'),
  );
  return tooLong ? `This title is too long for ${pageSizeLabel(spec.pageSize)}. Shorten it.` : null;
}

/** A level's or audience's size (and rings, for a circular maze), within what fits. */
function presetFor(next: MazeMakerSettings): MazeMakerSettings {
  const { audience, difficulty, cellStyle } = next;
  if (cellStyle !== 'circle') return { ...next, ...presetSize(audience, difficulty, sizeLimit(next, next.perPage)) };
  // The squares' size waits under the rings; it follows the level too, within what squares could be.
  const { cellStyle: _, rings: __, ...square } = next;
  const rings = mazeRings[audience][difficulty];
  return { ...next, ...presetSize(audience, difficulty, sizeLimit(square, next.perPage)), rings: Math.min(rings, sizeLimit(next, next.perPage)?.rows ?? rings) };
}

/** A new level: its algorithm and endpoints, and the middle of its size range within what fits. */
export function applyLevel(s: MazeMakerSettings, difficulty: MazeDifficulty): MazeMakerSettings {
  const { algorithm, endpoints } = mazePresets[difficulty];
  return presetFor({ ...s, difficulty, algorithm, endpoints });
}

/** A new audience: its size for the level within what fits; the paths and Finish stay. */
export function applyAudience(s: MazeMakerSettings, audience: MazeAudience): MazeMakerSettings {
  return presetFor({ ...s, audience });
}

/** The job label (and seed name) of maze `index` (0-based): 'puzzle-1'. */
export const puzzleLabel = (index: number): string => `puzzle-${index + 1}`;

/** The worker job's items: one per maze, labelled 'puzzle-1' … so each seeds itself from the job seed. */
export function mazeJobItems(s: Pick<MazeMakerSettings, 'cols' | 'rows' | 'algorithm' | 'endpoints' | 'perPage' | 'shape' | 'cellStyle' | 'rings'>): Extract<JobItem, { kind: 'maze' }>[] {
  const options = { ...mazeSizeOf(s), algorithm: s.algorithm, endpoints: s.endpoints, ...(s.shape && { shape: s.shape }), ...(s.cellStyle && { cellStyle: s.cellStyle }) };
  return Array.from({ length: s.perPage }, (_, i) => ({ kind: 'maze' as const, label: puzzleLabel(i), options: { ...options } }));
}

/** "kids-maze-easy.pdf" from the title and difficulty; "maze" is added when the title doesn't say it. */
export function pdfFileName(title: string, difficulty: MazeDifficulty): string {
  const slug = slugify(title);
  const base = /(^|-)mazes?(-|$)/.test(slug) ? slug : slug ? `${slug}-maze` : 'maze';
  return `${base}-${difficulty}.pdf`;
}

/** Where an opening is, in words: "at the top left", "on the right side, halfway down". */
export function openingPlace({ cols, rows, settings }: Pick<MazeResult, 'cols' | 'rows'> & { settings?: MazeResult['settings'] }, { cell, side }: MazeOpening): string {
  if (settings?.cellStyle === 'circle') {
    const { index, count } = circleCells(rows)[cell]!;
    const turn = (index + 0.5) / count;
    if (turn < 0.125 || turn > 0.875) return 'at the top';
    if (turn >= 0.375 && turn <= 0.625) return 'at the bottom';
    return `on the ${turn < 0.5 ? 'right' : 'left'} side`;
  }
  const third = (i: number, n: number) => Math.min(2, Math.floor((i * 3) / n));
  const col = third(cell % cols, cols);
  const row = third(Math.floor(cell / cols), rows);
  const across = ['left', 'centre', 'right'][col];
  const down = ['near the top', 'halfway down', 'near the bottom'][row];
  if (side === 'N') return `at the top ${across}`;
  if (side === 'S') return `at the bottom ${across}`;
  return `on the ${side === 'E' ? 'right' : 'left'} side, ${down}`;
}

const times = (n: number) => (n === 1 ? 'once' : `${n} times`);

/** A maze's size, solution, turns and dead ends, in plain words. */
export function mazeFacts({ cols, rows, metrics, settings }: Pick<MazeResult, 'cols' | 'rows' | 'metrics'> & { settings?: MazeResult['settings'] }): string {
  const shape = settings?.shape ? ` in a ${settings.shape} shape` : '';
  const ends = metrics.deadEnds === 0 ? 'No dead ends' : `${metrics.deadEnds} dead ${metrics.deadEnds === 1 ? 'end' : 'ends'}`;
  const cells = cellsWord(settings?.cellStyle);
  const size = settings?.cellStyle === 'circle' ? `Circle of ${rows} rings` : `${cols} × ${rows} ${cells}${shape}`;
  return `${size}. The solution passes through ${metrics.solutionLength} ${cells} and turns ${times(metrics.turns)}. ${ends}.`;
}

const ends = (m: MazeResult) => `Start ${openingPlace(m, m.openings[0])}, Finish ${openingPlace(m, m.openings[1])}`;

/** The preview's accessible name: how many mazes, their size, where Start and Finish are, and each solution's length. */
export function mazeSummary(results: readonly MazeResult[], difficulty: MazeDifficulty): string {
  const level = levelLabel(difficulty);
  const first = results[0]!;
  const shaped = first.settings?.shape ? `${first.settings.shape}-shaped ` : '';
  const cells = cellsWord(first.settings?.cellStyle);
  const circle = first.settings?.cellStyle === 'circle';
  const hex = circle ? 'circular ' : first.settings?.cellStyle ? 'hexagon ' : '';
  const size = circle ? `${first.rows} rings` : `${first.cols} by ${first.rows} ${cells}`;
  if (results.length === 1) return `${level} ${shaped}${hex}maze, ${size}. ${ends(first)}. The solution passes through ${first.metrics.solutionLength} ${cells}.`;
  const each = results.map((m, i) => `Puzzle ${i + 1}: ${ends(m)}; solution ${m.metrics.solutionLength} ${cells}.`);
  return `${results.length} ${level.toLowerCase()} ${shaped}${hex}mazes, ${size} each. ${each.join(' ')}`;
}
