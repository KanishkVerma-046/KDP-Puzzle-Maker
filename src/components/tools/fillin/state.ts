import { batch, computed, effect, signal } from '@preact/signals';
import { toolError, type ToolError } from '@components/generator/errors';
import { createIslandStart, type Island } from '@components/generator/islands';
import { differs } from '@components/generator/late-island';
import { linkSearch } from '@components/generator/link-search';
import { createPrint, runOutput, SEED_INVALID, SETTINGS_INVALID, whenDecided, type Output } from '@components/generator/output';
import { downloadPrintable, pdfStatus, prefetchPdf } from '@components/generator/pdf-download';
import { loadPreviewFont } from '@components/generator/preview-font';
import { createPuzzleRunner } from '@components/generator/puzzle-runner';
import { randomSeed } from '@components/generator/random-seed';
import { syncUrl } from '@components/generator/url-sync';
import type { FillinResult } from '@lib/puzzles';
import {
  FILLIN_DEFAULTS,
  fillinJobItems,
  fillinPageOptions,
  fillinSearch,
  fillinSummary,
  fitProblem,
  parseFillinSearch,
  pdfFileName,
  perPageAllowed,
  titleProblem,
  type FillinMakerSettings,
} from '@lib/tools/fillin';

/*
 * State shared by the number fill-in maker's three islands (settings, actions, preview):
 * one module instance per page. Logic lives in @lib/tools/fillin; generation runs in the
 * puzzle worker through the shared runner (one job item a puzzle), PDFs in the PDF worker.
 */

export const settings = signal<FillinMakerSettings>(FILLIN_DEFAULTS);
export const runner = createPuzzleRunner('fillin');
export const downloading = signal(false);
/** The seed field shows something that isn't a seed. */
export const seedInvalid = signal(false);
export const exportError = signal<ToolError | null>(null);
/** One line for the polite live region, after the visitor's first change. */
export const announcement = signal('');
export { pdfStatus };

let touched = false;
/** The URL has been read (see islands.ts). */
const started = signal(false);

export const titleError = computed(() => titleProblem(settings.value));
/** Why the puzzles don't fit the page, with what would. */
export const fitError = computed(() => (titleError.value ? null : fitProblem(settings.value)));
export const allowedPerPage = computed(() => perPageAllowed(settings.value));
export const pageOptions = computed(() => fillinPageOptions(settings.value));
/** Everything needed to make the puzzles is valid (nothing unprintable or too big is made). */
export const ready = computed(() => !titleError.value && !fitError.value);
export const generationError = computed(() => {
  const failure = runner.failure.value;
  return failure ? toolError(failure, { puzzle: 'number fill-in', seed: settings.value.seed, log: false }) : null;
});

const request = () => ({ seed: settings.value.seed, items: fillinJobItems(settings.value) });

/** Whether Download and Print may use the puzzles on screen. */
export const output = computed<Output>(() => {
  if (!started.value) return { kind: 'pending', arriving: true };
  if (seedInvalid.value) return SEED_INVALID;
  if (!ready.value) return SETTINGS_INVALID;
  return runOutput(runner.status(request()), 'puzzles');
});

/** Sets up the state for server rendering and hydration: the page's sample puzzle. */
export function init({ sample }: { sample?: FillinResult[] } = {}) {
  if (sample && !runner.results.value) runner.adopt({ seed: FILLIN_DEFAULTS.seed, items: fillinJobItems(FILLIN_DEFAULTS) }, sample);
}

/** Reads the URL, then keeps the puzzles and the URL in step with every change. Runs once. */
function run() {
  const search = linkSearch();
  const parsed = parseFillinSearch(search);
  if (!new URLSearchParams(search).has('page') && navigator.language !== 'en-US') parsed.pageSize = 'a4';
  settings.value = parsed;

  let first = true;
  effect(() => {
    if (!ready.value) return runner.hold();
    runner.request(request(), { now: first });
    first = false;
  });
  effect(() => {
    if (settings.value.largePrint) void loadPreviewFont();
  });
  effect(() => {
    const failure = runner.failure.value;
    if (failure) toolError(failure, { puzzle: 'number fill-in', seed: settings.peek().seed });
  });
  effect(() => {
    const results = runner.results.value;
    if (results && touched) announcement.value = `Puzzles updated. ${fillinSummary(results.slice(0, 1), { total: results.length })}`;
  });
  syncUrl(settings, fillinSearch, () => touched);
}

/** The state is no longer what the server HTML was drawn with (see late-island.tsx). */
export const moved = () => differs(settings.peek(), FILLIN_DEFAULTS);

/** Each island calls this once mounted; state changes start when all three have (see islands.ts). */
export const start: (island: Island) => void = createIslandStart(run, started);

/** Changes settings (a visitor's change: written to the URL from now on). */
export function update(patch: Partial<FillinMakerSettings>) {
  touched = true;
  batch(() => {
    settings.value = { ...settings.value, ...patch };
    exportError.value = null;
  });
}

/** The title as typed, until a pause: every change of settings redraws all the preview pages. */
export const titleDraft = signal<string | null>(null);
const TYPING_PAUSE_MS = 250;
let titleTimer: ReturnType<typeof setTimeout> | undefined;

export function commitTitle() {
  clearTimeout(titleTimer);
  const title = titleDraft.peek();
  if (title === null) return;
  batch(() => {
    titleDraft.value = null;
    update({ title });
  });
}

export function typeTitle(title: string) {
  titleDraft.value = title;
  clearTimeout(titleTimer);
  titleTimer = setTimeout(commitTitle, TYPING_PAUSE_MS);
}

export const newPuzzles = () => update({ seed: randomSeed() });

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
        kind: 'fillin',
        results,
        perPage: s.perPage,
        pageSize: s.pageSize,
        includeAnswerPage: s.answerPage,
        largePrint: s.largePrint,
        ...(s.title && { title: s.title }),
        ...(s.credit !== null && { credit: s.credit }),
      },
      pdfFileName(s.title),
    );
  } catch (error) {
    exportError.value = toolError(error, { puzzle: 'number fill-in', seed: settings.peek().seed });
  } finally {
    downloading.value = false;
  }
}

export const { print, printing } = createPrint(output, () => [settings.peek()]);
