import { computed, effect, signal } from '@preact/signals';
import { toolError, type ToolError } from '@components/generator/errors';
import { createIslandStart, type Island } from '@components/generator/islands';
import { differs } from '@components/generator/late-island';
import { downloadPrintable, pdfStatus, prefetchPdf } from '@components/generator/pdf-download';
import { createPrint, runOutput, SEED_INVALID, SETTINGS_INVALID, whenDecided, type Output } from '@components/generator/output';
import { createPuzzleRunner } from '@components/generator/puzzle-runner';
import { randomSeed } from '@components/generator/random-seed';
import { linkSearch } from '@components/generator/link-search';
import { syncUrl } from '@components/generator/url-sync';
import type { SheetCount } from '@lib/pdf/fit';
import type { MazeAudience, MazeDifficulty, MazeResult } from '@lib/puzzles';
import { MAZE_MIN_CELL_IN } from '@lib/puzzles/maze/presets';
import { mazeShapeProblem } from '@lib/puzzles/maze/shape';
import { isShapeId } from '@lib/puzzles/wordsearch/shapes';
import { pageSizeOptions } from '@lib/tools/generator';
import {
  applyAudience,
  applyLevel,
  cellError as cellProblem,
  clampPerPage,
  clampSize,
  levelLabel,
  MAZE_DEFAULTS,
  mazeJobItems,
  mazeSearch,
  mazeSizeOf,
  mazeSummary,
  parseMazeSearch,
  pdfFileName,
  shapeError as shapeProblem,
  perPageAllowed,
  perPageNote,
  sizeLimit,
  sizeNote,
  titleProblem,
  withCellStyle,
  type MazeMakerSettings,
} from '@lib/tools/maze';

/*
 * State shared by the maze maker's three islands (settings, actions, preview): one module
 * instance per page. Logic lives in @lib/tools/maze; generation runs in the puzzle worker
 * through the shared runner (one job item per maze), PDFs in the PDF worker.
 */

export const settings = signal<MazeMakerSettings>(MAZE_DEFAULTS);
export const runner = createPuzzleRunner('maze');
export const downloading = signal(false);
/** The seed field shows something that isn’t a seed. */
export const seedInvalid = signal(false);
export const exportError = signal<ToolError | null>(null);
/** One line for the polite live region, after the visitor's first change. */
export const announcement = signal('');
export { pdfStatus };

let touched = false;
/** The URL has been read (see islands.ts). */
const started = signal(false);

const spec = computed(() => {
  const { pageSize, audience, title, difficulty, endpoints, answerPage, credit, cellStyle } = settings.value;
  return { pageSize, audience, title, difficulty, endpoints, answerPage, credit, ...(cellStyle && { cellStyle }) };
});
/** The mazes-per-page counts both pages can hold. */
export const allowedPerPage = computed(() => perPageAllowed(spec.value));
export const perPageHint = computed(() => perPageNote(spec.value, allowedPerPage.value));
/** The largest maze for the current count, or null when none fits. */
export const limit = computed(() => sizeLimit(spec.value, settings.value.perPage));
export const sizeHint = computed(() => (limit.value ? sizeNote({ ...spec.value, perPage: settings.value.perPage }, limit.value) : null));
/** Why the chosen shape can't be drawn with these settings, or null. */
export const shapeError = computed(() => shapeProblem(settings.value, limit.value));
/** Why hexagon cells can't be used with these settings, or null. */
export const cellError = computed(() => cellProblem(settings.value, limit.value));
export const titleError = computed(() => titleProblem(spec.value));
/** The smallest printed square for the audience, in inches. */
export const minCellSizeIn = computed(() => MAZE_MIN_CELL_IN[settings.value.audience]);
/**
 * The page size menu: Letter, A4, then the KDP trims, with any size that can't hold even
 * one maze with these settings disabled (the current one stays selectable).
 */
export const pageOptions = computed(() => {
  const s = spec.value;
  return pageSizeOptions().map((option) =>
    'options' in option
      ? { ...option, options: option.options.map((o) => ({ ...o, disabled: o.value !== s.pageSize && perPageAllowed({ ...s, pageSize: o.value }).length === 0 })) }
      : option,
  );
});
/** Everything needed to make the mazes is valid. */
export const ready = computed(() => {
  const s = settings.value;
  const lim = limit.value;
  const size = mazeSizeOf(s);
  return !titleError.value && !shapeError.value && !cellError.value && allowedPerPage.value.includes(s.perPage) && lim !== null && size.cols <= lim.cols && size.rows <= lim.rows;
});
export const generationError = computed(() => {
  const failure = runner.failure.value;
  return failure ? toolError(failure, { puzzle: 'maze', seed: settings.value.seed, log: false }) : null;
});

const request = () => ({ seed: settings.value.seed, items: mazeJobItems(settings.value) });

/** Whether Download and Print may use the mazes on screen. */
export const output = computed<Output>(() => {
  if (!started.value) return { kind: 'pending', arriving: true };
  if (seedInvalid.value) return SEED_INVALID;
  if (!ready.value) return SETTINGS_INVALID;
  return runOutput(runner.status(request()), 'mazes');
});

/** Sets up the state for server rendering and hydration: the page's sample maze for the default settings. */
export function init({ sample }: { sample?: MazeResult[] }) {
  if (sample && !runner.results.value) runner.adopt({ seed: MAZE_DEFAULTS.seed, items: mazeJobItems(MAZE_DEFAULTS) }, sample);
}

/** Reads the URL, then keeps the mazes and the URL in step with every change. Runs once. */
function run() {
  const parsed = parseMazeSearch(linkSearch());
  if (!new URLSearchParams(window.location.search).has('page') && navigator.language !== 'en-US') parsed.pageSize = 'a4';
  settings.value = parsed;

  let first = true;
  effect(() => {
    if (!ready.value) return runner.hold();
    runner.request(request(), { now: first });
    first = false;
  });
  // Keep the count, then the size, within what the page can hold.
  effect(() => {
    const allowed = allowedPerPage.value;
    const { perPage, cellStyle } = settings.value;
    // Hexagons and rings never change the count or the size by themselves: cellError says what to change.
    if (cellStyle) return;
    if (allowed.length > 0 && !allowed.includes(perPage)) settings.value = { ...settings.value, perPage: clampPerPage(perPage, allowed) };
  });
  effect(() => {
    const lim = limit.value;
    const s = settings.value;
    if (!lim || s.cellStyle || (s.cols <= lim.cols && s.rows <= lim.rows)) return;
    // A size the shape can't take is left as chosen: the shape field says what to change.
    const size = clampSize(s, lim);
    if (!s.shape || !mazeShapeProblem(s.shape, size.cols, size.rows)) settings.value = { ...s, ...size };
  });
  // Log each failed run once, with its seed (the message above is recomputed on every render).
  effect(() => {
    const failure = runner.failure.value;
    if (failure) toolError(failure, { puzzle: 'maze', seed: settings.peek().seed });
  });
  effect(() => {
    const results = runner.results.value;
    if (results && touched) announcement.value = `Mazes updated. ${mazeSummary(results, settings.peek().difficulty)}`;
  });
  effect(() => {
    if (runner.stopped.value) announcement.value = 'Stopped. The preview shows the last mazes made.';
  });
  syncUrl(settings, mazeSearch, () => touched);
}

/** The settings are no longer the ones the server HTML was drawn with (see late-island.tsx). */
export const moved = () => differs(settings.peek(), MAZE_DEFAULTS);

/** Each island calls this once mounted; state changes start when all three have (see islands.ts). */
export const start: (island: Island) => void = createIslandStart(run, started);

/** Changes settings (a visitor's change: written to the URL from now on). */
export function update(patch: Partial<MazeMakerSettings>) {
  touched = true;
  settings.value = { ...settings.value, ...patch };
}

/** A new level sets its algorithm, endpoints and a size from its range that fits. */
export function setLevel(difficulty: MazeDifficulty) {
  touched = true;
  settings.value = applyLevel(settings.value, difficulty);
}

/** A new audience sets its size for the level (kids' ranges suit 0.4 in squares). */
export function setAudience(audience: MazeAudience) {
  touched = true;
  settings.value = applyAudience(settings.value, audience);
}
/** A maze shape, or '' for the rectangle: absent from the settings, as before shapes. */
export function setShape(shape: string) {
  touched = true;
  const { shape: _, ...rest } = settings.value;
  settings.value = isShapeId(shape) ? { ...rest, shape } : rest;
}
/** The rings last chosen, with the level they went with: they come back with the circle. */
let keptRings: { level: string; rings: number } | undefined;

/** Square cells ('') leave the field out of the settings, as before hexagons. */
export function setCellStyle(style: string) {
  touched = true;
  const { audience, difficulty, rings } = settings.value;
  const level = `${audience} ${difficulty}`;
  if (rings !== undefined) keptRings = { level, rings };
  const next = withCellStyle(settings.value, style);
  settings.value = next.cellStyle === 'circle' && keptRings?.level === level ? { ...next, rings: keptRings.rings } : next;
}
export const setPerPage = (perPage: SheetCount) => update({ perPage });
export const newMazes = () => update({ seed: randomSeed() });
/** Stops a slow run; the preview keeps the last mazes made. */
export const cancel = () => runner.cancel();
/** After a stop: make the mazes for the current settings. */
export const retry = () => {
  if (ready.value) runner.request(request(), { now: true });
};

let warmed = false;
/** The first interaction with the tool: start loading the PDF code in the background. */
export function warm() {
  if (warmed) return;
  warmed = true;
  prefetchPdf();
}

export async function download() {
  if (downloading.value) return;
  warm();
  downloading.value = true;
  exportError.value = null;
  try {
    // Only what was made from the settings shown: wait for a run under way, stop if there is none.
    if (!(await whenDecided(output))) return;
    const results = runner.results.peek()!;
    const s = settings.value;
    await downloadPrintable(
      {
        kind: 'maze',
        results,
        minCellSizeIn: MAZE_MIN_CELL_IN[s.audience],
        difficultyLabel: levelLabel(s.difficulty),
        pageSize: s.pageSize,
        includeAnswerPage: s.answerPage,
        largePrint: false,
        ...(s.title && { title: s.title }),
        ...(s.credit !== null && { credit: s.credit }),
      },
      pdfFileName(s.title, s.difficulty),
    );
  } catch (error) {
    exportError.value = toolError(error, { puzzle: 'maze', seed: settings.peek().seed });
  } finally {
    downloading.value = false;
  }
}

export const { print, printing } = createPrint(output, () => [settings.peek()]);
