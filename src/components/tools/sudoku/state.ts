import { computed, effect, signal } from '@preact/signals';
import { toolError, type ToolError } from '@components/generator/errors';
import { createIslandStart, type Island } from '@components/generator/islands';
import { differs } from '@components/generator/late-island';
import { downloadPrintable, pdfStatus, prefetchPdf } from '@components/generator/pdf-download';
import { loadPreviewFont } from '@components/generator/preview-font';
import { createPrint, runOutput, SEED_INVALID, SETTINGS_INVALID, whenDecided, type Output } from '@components/generator/output';
import { createPuzzleRunner } from '@components/generator/puzzle-runner';
import { randomSeed } from '@components/generator/random-seed';
import { linkSearch } from '@components/generator/link-search';
import { syncUrl } from '@components/generator/url-sync';
import type { SudokuSheetCount } from '@lib/pdf/fit';
import type { SudokuGridSize, SudokuResult } from '@lib/puzzles';
import { pageSizeOptions } from '@lib/tools/generator';
import {
  clampPerPage,
  levelForSize,
  parseSudokuSearch,
  pdfFileName,
  perPageAllowed,
  perPageNote,
  sheetLevelLabel,
  sheetSummary,
  SUDOKU_DEFAULTS,
  sudokuJobItems,
  sudokuSearch,
  titleProblem,
  type SudokuMakerSettings,
} from '@lib/tools/sudoku';

/*
 * State shared by the sudoku maker's three islands (settings, actions, preview): one
 * module instance per page. Logic lives in @lib/tools/sudoku; generation runs in the
 * puzzle worker through the shared runner (one job item per puzzle), PDFs in the PDF worker.
 */

export const settings = signal<SudokuMakerSettings>(SUDOKU_DEFAULTS);
export const runner = createPuzzleRunner('sudoku');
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
  const { pageSize, largePrint, title, difficulty, answerPage, credit, size } = settings.value;
  return { pageSize, largePrint, title, difficulty, answerPage, credit, size };
});
/** The puzzles-per-page counts both pages can hold. */
export const allowedPerPage = computed(() => perPageAllowed(spec.value));
export const perPageHint = computed(() => perPageNote(spec.value, allowedPerPage.value));
export const titleError = computed(() => titleProblem(spec.value));
/**
 * The page size menu: Letter, A4, then the KDP trims, with any size that can't hold even
 * one puzzle with these settings disabled (the current one stays selectable).
 */
export const pageOptions = computed(() => {
  const s = spec.value;
  return pageSizeOptions().map((option) =>
    'options' in option
      ? { ...option, options: option.options.map((o) => ({ ...o, disabled: o.value !== s.pageSize && perPageAllowed({ ...s, pageSize: o.value }).length === 0 })) }
      : option,
  );
});
/** Everything needed to make the puzzles is valid. */
export const ready = computed(() => !titleError.value && allowedPerPage.value.includes(settings.value.perPage));
export const generationError = computed(() => {
  const failure = runner.failure.value;
  return failure ? toolError(failure, { puzzle: 'sudoku', seed: settings.value.seed, log: false }) : null;
});

const request = () => ({ seed: settings.value.seed, items: sudokuJobItems(settings.value) });

/** Whether Download and Print may use the puzzles on screen. */
export const output = computed<Output>(() => {
  if (!started.value) return { kind: 'pending', arriving: true };
  if (seedInvalid.value) return SEED_INVALID;
  if (!ready.value) return SETTINGS_INVALID;
  return runOutput(runner.status(request()), 'puzzles');
});

/** Sets up the state for server rendering and hydration: the page's sample puzzles for the default settings. */
export function init({ sample }: { sample?: SudokuResult[] }) {
  if (sample && !runner.results.value) runner.adopt({ seed: SUDOKU_DEFAULTS.seed, items: sudokuJobItems(SUDOKU_DEFAULTS) }, sample);
}

/** Reads the URL, then keeps the puzzles and the URL in step with every change. Runs once. */
function run() {
  const parsed = parseSudokuSearch(linkSearch());
  if (!new URLSearchParams(window.location.search).has('page') && navigator.language !== 'en-US') parsed.pageSize = 'a4';
  settings.value = parsed;

  let first = true;
  effect(() => {
    if (!ready.value) return runner.hold();
    runner.request(request(), { now: first });
    first = false;
  });
  // Keep the count within what the page can hold.
  effect(() => {
    const allowed = allowedPerPage.value;
    const perPage = settings.value.perPage;
    if (allowed.length > 0 && !allowed.includes(perPage)) settings.value = { ...settings.value, perPage: clampPerPage(perPage, allowed) };
  });
  effect(() => {
    if (settings.value.largePrint) void loadPreviewFont();
  });
  // Log each failed run once, with its seed (the message above is recomputed on every render).
  effect(() => {
    const failure = runner.failure.value;
    if (failure) toolError(failure, { puzzle: 'sudoku', seed: settings.peek().seed });
  });
  effect(() => {
    const results = runner.results.value;
    if (results && touched) announcement.value = `Puzzles updated. ${sheetSummary(results)}`;
  });
  effect(() => {
    if (runner.stopped.value) announcement.value = 'Stopped. The preview shows the last puzzles made.';
  });
  syncUrl(settings, sudokuSearch, () => touched);
}

/** The settings are no longer the ones the server HTML was drawn with (see late-island.tsx). */
export const moved = () => differs(settings.peek(), SUDOKU_DEFAULTS);

/** Each island calls this once mounted; state changes start when all three have (see islands.ts). */
export const start: (island: Island) => void = createIslandStart(run, started);

/** Changes settings (a visitor's change: written to the URL from now on). */
export function update(patch: Partial<SudokuMakerSettings>) {
  touched = true;
  settings.value = { ...settings.value, ...patch };
}

export const setPerPage = (perPage: SudokuSheetCount) => update({ perPage });
/** A new grid size; a level the size doesn't offer (hard on 4 × 4) becomes medium. */
export const setSize = (size: SudokuGridSize) => update({ size, difficulty: levelForSize(settings.value.difficulty, size) });
export const newPuzzles = () => update({ seed: randomSeed() });
/** Stops a slow run; the preview keeps the last puzzles made. */
export const cancel = () => runner.cancel();
/** After a stop: make the puzzles for the current settings. */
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
    const difficulty = results[0]!.settings.difficulty;
    const size = results[0]!.settings.size ?? 9;
    await downloadPrintable(
      {
        kind: 'sudoku',
        results,
        difficultyLabel: sheetLevelLabel(difficulty, size),
        pageSize: s.pageSize,
        includeAnswerPage: s.answerPage,
        largePrint: s.largePrint,
        ...(s.title && { title: s.title }),
        ...(s.credit !== null && { credit: s.credit }),
      },
      pdfFileName(s.title, difficulty, size),
    );
  } catch (error) {
    exportError.value = toolError(error, { puzzle: 'sudoku', seed: settings.peek().seed });
  } finally {
    downloading.value = false;
  }
}

export const { print, printing } = createPrint(output, () => [settings.peek()]);
