import { batch, computed, effect, signal, untracked } from '@preact/signals';
import { toolError, type ToolError } from '@components/generator/errors';
import { createIslandStart, type Island } from '@components/generator/islands';
import { differs } from '@components/generator/late-island';
import { linkSearch } from '@components/generator/link-search';
import { blocked, createPrint, runOutput, SEED_INVALID, SETTINGS_INVALID, whenDecided, type Output } from '@components/generator/output';
import { downloadPrintable, pdfStatus, prefetchPdf } from '@components/generator/pdf-download';
import { loadPreviewFont } from '@components/generator/preview-font';
import { createPuzzleRunner } from '@components/generator/puzzle-runner';
import { randomSeed } from '@components/generator/random-seed';
import { syncUrl } from '@components/generator/url-sync';
import type { CrosswordResult } from '@lib/puzzles';
import { characterProblem } from '@lib/printable-text';
import {
  checkEntries,
  CROSSWORD_DEFAULTS,
  CROSSWORD_LIMITS,
  crosswordJobItems,
  crosswordSearch,
  fitProblem,
  fits,
  pageSizeOptions,
  parseCrosswordSearch,
  parseEntries,
  pdfFileName,
  shareNote,
  thinPuzzles,
  unplacedWords,
  type CrosswordSettings,
} from '@lib/tools/crossword';
import { SAMPLE_TEXT } from '@lib/tools/crossword-sample';

/*
 * State shared by the crossword maker's three islands (settings, actions, preview): one
 * module instance per page. Logic lives in @lib/tools/crossword; generation runs in the
 * puzzle worker through the shared runner (one job item a puzzle), PDFs in the PDF worker.
 * Nothing typed is kept in the URL or on the device.
 */

/** Errors under the text box wait for this pause in typing. */
const SETTLE_MS = 600;

export const settings = signal<CrosswordSettings>(CROSSWORD_DEFAULTS);
export const listText = signal(SAMPLE_TEXT);
export const listSettled = signal(true);
export const runner = createPuzzleRunner('crossword');
/** A second runner, to check that fewer words would fit before saying so. */
const probe = createPuzzleRunner('crossword', { debounceMs: 100 });
export const downloading = signal(false);
export const seedInvalid = signal(false);
export const exportError = signal<ToolError | null>(null);
/** One line for the polite live region, after the visitor's first change. */
export const announcement = signal('');
export { pdfStatus };

/** The build-time puzzle, and the request the visitor accepted words left out of. */
let sample: CrosswordResult[] = [];
const accepted = signal('');
let touched = false;
const started = signal(false);

export const list = computed(() => checkEntries(parseEntries(listText.value), settings.value.largePrint));
export const share = computed(() => (list.value.errors.length ? null : shareNote(list.value.words.length, settings.value)));
export const titleError = computed(() => characterProblem('The title', settings.value.title, settings.value.largePrint) || null);
const valid = computed(() => list.value.errors.length === 0 && !titleError.value);

const request = (words = settings.value.words) => {
  const s = settings.value;
  return { seed: s.seed, items: crosswordJobItems({ words, puzzles: s.puzzles, seed: s.seed }, list.value.words) };
};
const requestKey = computed(() => JSON.stringify(request()));

/** The puzzles on screen: the last ones made. */
export const results = computed(() => runner.results.value ?? sample);
/** Whether the puzzles on screen are the ones these settings make. */
const current = computed(() => {
  requestKey.value;
  runner.results.value;
  return valid.value && runner.status(request()) === 'shown';
});
export const unplaced = computed(() => (current.value ? unplacedWords(results.value) : []));
/** Too few words in a grid to leave the rest out. */
export const thin = computed(() => (current.value ? thinPuzzles(results.value) : []));
export const unplacedAccepted = computed(() => accepted.value === requestKey.value);

/** The most words in each puzzle found to fit, when the asked number doesn't. */
const fewer = signal<number | null>(null);
const misfit = computed(() => (current.value ? fitProblem(settings.value, results.value, list.value.clues) : null));
/** Why the puzzles don't fit the page, with what would. */
export const fitError = computed(() => (misfit.value ? fitProblem(settings.value, results.value, list.value.clues, fewer.value) : null));

export const pageOptions = computed(() => pageSizeOptions());
export const generationError = computed(() => {
  const failure = runner.failure.value;
  return failure ? toolError(failure, { puzzle: 'crossword', seed: settings.value.seed, log: false }) : null;
});

/** Whether Download and Print may use the puzzles on screen. */
export const output = computed<Output>(() => {
  if (!started.value) return { kind: 'pending', arriving: true };
  if (seedInvalid.value) return SEED_INVALID;
  if (!valid.value) return SETTINGS_INVALID;
  const run = runOutput(runner.status(request()), 'puzzles');
  if (run.kind !== 'ready') return run;
  if (fitError.value) return SETTINGS_INVALID;
  if (thin.value.length > 0) return blocked(`A grid holds fewer than ${CROSSWORD_LIMITS.minWords} words. See the message above the preview.`);
  if (unplaced.value.length > 0 && !unplacedAccepted.value) return blocked('Some words didn’t fit a grid. See the message above the preview.');
  return run;
});

/** Sets up the state for server rendering and hydration. Every island calls it on each render. */
export function init(given: { sample?: CrosswordResult[] }) {
  if (given.sample && sample.length === 0) {
    sample = given.sample;
    runner.adopt({ seed: CROSSWORD_DEFAULTS.seed, items: crosswordJobItems(CROSSWORD_DEFAULTS, checkEntries(parseEntries(SAMPLE_TEXT), false).words) }, sample);
  }
}

/**
 * Looks for a smaller word count that fits, halving the range one run at a time. A count is
 * named only once its puzzles are made, fit, and hold every word.
 */
function findFewer() {
  let checked = '';
  let low: number = CROSSWORD_LIMITS.minWords;
  let high = 0;
  /** The count being tried; below the fewest once the search is over. */
  const at = signal(0);
  const next = () => (low > high ? 0 : Math.ceil((low + high) / 2));
  effect(() => {
    const problem = misfit.value;
    const clues = list.value.clues;
    const context = problem ? requestKey.value + JSON.stringify([settings.value, clues]) : '';
    if (context !== checked) {
      checked = context;
      fewer.value = null;
      low = CROSSWORD_LIMITS.minWords;
      high = problem ? Math.min(settings.value.words, list.value.words.length) - 1 : 0;
      at.value = next();
    }
    const count = at.value;
    if (!problem || count < CROSSWORD_LIMITS.minWords) return probe.hold();
    const candidate = untracked(() => request(count));
    probe.request(candidate);
    probe.results.value;
    if (probe.status(candidate) !== 'shown') return;
    const made = probe.results.peek()!;
    if (fits(settings.peek(), made, clues) && unplacedWords(made).length === 0) {
      fewer.value = count;
      low = count + 1;
    } else high = count - 1;
    at.value = next();
  });
}

/** Reads the URL, then keeps the puzzles and the URL in step with every change. Runs once. */
function run() {
  const search = linkSearch();
  const params = new URLSearchParams(search);
  const parsed = parseCrosswordSearch(search);
  if (!params.has('page') && navigator.language !== 'en-US') parsed.pageSize = 'a4';
  settings.value = parsed;

  let first = true;
  effect(() => {
    if (!valid.value) return runner.hold();
    runner.request(request(), { now: first });
    first = false;
  });
  findFewer();
  effect(() => {
    if (settings.value.largePrint) void loadPreviewFont();
  });
  effect(() => {
    const failure = runner.failure.value;
    if (failure) toolError(failure, { puzzle: 'crossword', seed: settings.peek().seed });
  });
  effect(() => {
    const made = runner.results.value;
    if (made && touched) {
      const left = unplacedWords(made).reduce((sum, u) => sum + u.words.length, 0);
      announcement.value = `Puzzles updated.${left ? ` ${left} ${left === 1 ? 'word' : 'words'} didn’t fit.` : ''}`;
    }
  });
  syncUrl(settings, crosswordSearch, () => touched);
}

/** The state is no longer what the server HTML was drawn with (see late-island.tsx). */
export const moved = () => differs(settings.peek(), CROSSWORD_DEFAULTS) || listText.peek() !== SAMPLE_TEXT;

export const start: (island: Island) => void = createIslandStart(run, started);

/** Changes settings (a visitor's change: written to the URL from now on). */
export function update(patch: Partial<CrosswordSettings>) {
  touched = true;
  settings.value = { ...settings.value, ...patch };
}

let timer: ReturnType<typeof setTimeout> | undefined;

/** The visitor typed in the list: the sample's title goes with the sample. */
export function setListText(text: string) {
  touched = true;
  batch(() => {
    listText.value = text;
    if (settings.value.title === CROSSWORD_DEFAULTS.title) settings.value = { ...settings.value, title: '' };
    listSettled.value = false;
  });
  clearTimeout(timer);
  timer = setTimeout(settleList, SETTLE_MS);
}

export function settleList() {
  clearTimeout(timer);
  listSettled.value = true;
}

export const acceptUnplaced = () => (accepted.value = requestKey.value);
export const newPuzzles = () => update({ seed: randomSeed() });

let warmed = false;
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
    const s = settings.value;
    await downloadPrintable(
      {
        kind: 'crossword',
        results: results.peek(),
        clues: list.peek().clues,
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
    exportError.value = toolError(error, { puzzle: 'crossword', seed: settings.peek().seed });
  } finally {
    downloading.value = false;
  }
}

export const { print, printing } = createPrint(output, () => [settings.peek(), listText.peek()]);
