import { batch, computed, effect, signal } from '@preact/signals';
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
import { clueTemplate } from '@lib/clues';
import type { ScrambleHint, SheetCount } from '@lib/pdf/fit';
import type { ScrambleResult } from '@lib/puzzles';
import { parseWordList } from '@lib/tools/wordsearch';
import {
  checkScrambleWords,
  cluesProblem,
  countProblem,
  fitProblem,
  fits,
  makerClues,
  pageSizeOptions,
  parseScrambleSearch,
  pdfFileName,
  perPageAllowed,
  SCRAMBLE_DEFAULTS,
  scrambleJobItems,
  scrambleSearch,
  scrambleSummary,
  shareNote,
  titleProblem,
  type ScrambleMakerSettings,
} from '@lib/tools/scramble';
import { loadWordListWords, WORD_LIST_IDS, type WordListInfo } from '@lib/wordlists';
import { loadWordList } from '@lib/wordlists/load';

/*
 * State shared by the word scramble maker's three islands (settings, actions, preview):
 * one module instance per page. Logic lives in @lib/tools/scramble; generation runs in the
 * puzzle worker through the shared runner (one job item a puzzle), PDFs in the PDF worker.
 * Nothing typed is kept in the URL or on the device.
 */

/** Errors under the text boxes wait for this pause in typing. */
const SETTLE_MS = 600;

export const settings = signal<ScrambleMakerSettings>(SCRAMBLE_DEFAULTS);
export const wordsText = signal('');
export const themes = signal<WordListInfo[]>([]);
/** A theme waiting for the visitor to confirm replacing the words they typed. */
export const pendingTheme = signal<WordListInfo | null>(null);
/** The theme whose list is on its way (its id), and the title of one that didn't arrive. */
export const loadingTheme = signal<string | null>(null);
export const failedTheme = signal<string | null>(null);
export const wordsSettled = signal(true);
export const cluesSettled = signal(true);
export const runner = createPuzzleRunner('scramble');
export const downloading = signal(false);
/** The seed field shows something that isn't a seed. */
export const seedInvalid = signal(false);
export const exportError = signal<ToolError | null>(null);
/** One line for the polite live region, after the visitor's first change. */
export const announcement = signal('');
export { pdfStatus };

let drawnWords = '';
let touched = false;
/** The URL has been read (see islands.ts). */
const started = signal(false);
/** Only the latest theme choice applies. */
let themeLoad = 0;

export const words = computed(() => parseWordList(wordsText.value));
export const check = computed(() => checkScrambleWords(words.value, settings.value.largePrint));
export const countError = computed(() => countProblem(check.value.valid.length, settings.value.words));
export const share = computed(() => (check.value.errors.length ? null : shareNote(words.value.length, settings.value)));
export const titleError = computed(() => titleProblem(settings.value));
export const cluesError = computed(() => cluesProblem(settings.value, check.value.valid));
export const clues = computed(() => makerClues(settings.value, check.value.valid));
/** Why the puzzles don't fit the page, with what would. */
export const fitError = computed(() => (check.value.errors.length || countError.value || titleError.value ? null : fitProblem(settings.value, check.value.valid)));
export const allowedPerPage = computed(() => perPageAllowed(settings.value, check.value.valid));
/** The page size menu, with any trim that can't hold even one puzzle of these words disabled. */
export const pageOptions = computed(() => {
  const s = settings.value;
  const holds = (pageSize: string) => check.value.valid.length < 3 || fits({ ...s, pageSize, perPage: 1 }, check.value.valid);
  return pageSizeOptions().map((option) =>
    'options' in option ? { ...option, options: option.options.map((o) => ({ ...o, disabled: o.value !== s.pageSize && !holds(o.value) })) } : option,
  );
});
/** Everything needed to make the puzzles is valid (clues and fit don't change the puzzles, but nothing unprintable is made). */
export const ready = computed(() => check.value.errors.length === 0 && !countError.value && !titleError.value && !fitError.value);
export const generationError = computed(() => {
  const failure = runner.failure.value;
  return failure ? toolError(failure, { puzzle: 'word scramble', seed: settings.value.seed, log: false }) : null;
});

const request = () => ({ seed: settings.value.seed, items: scrambleJobItems(settings.value, words.value) });

/** Whether Download and Print may use the puzzles on screen. */
export const output = computed<Output>(() => {
  if (!started.value) return { kind: 'pending', arriving: true };
  if (seedInvalid.value) return SEED_INVALID;
  if (loadingTheme.value !== null) return { kind: 'blocked', reason: 'Loading the word list. Download and Print are ready once it arrives.', arriving: true };
  if (failedTheme.value !== null) return blocked(`The ${failedTheme.value} list didn’t load, so there is nothing to download or print. See the message by the theme.`);
  if (!ready.value || cluesError.value) return SETTINGS_INVALID;
  return runOutput(runner.status(request()), 'puzzles');
});

/** Sets up the state for server rendering and hydration: the theme list and the page's sample puzzle. */
export function init({ themeList, defaultWords, sample }: { themeList?: WordListInfo[]; defaultWords?: string[]; sample?: ScrambleResult[] }) {
  if (themeList && themes.value.length === 0) themes.value = themeList;
  // Once only: every island calls this on each render, and an emptied box stays empty.
  if (defaultWords && drawnWords === '' && wordsText.value === '') wordsText.value = drawnWords = defaultWords.join('\n');
  if (sample && !runner.results.value) runner.adopt({ seed: SCRAMBLE_DEFAULTS.seed, items: scrambleJobItems(SCRAMBLE_DEFAULTS, defaultWords ?? []) }, sample);
}

const themeTitle = (id: string) => themes.peek().find((t) => t.id === id)?.title ?? id;

function themeDidNotLoad(id: string, error: unknown) {
  console.warn(`[word scramble] word list ${id} failed to load:`, error);
  batch(() => {
    loadingTheme.value = null;
    failedTheme.value = themeTitle(id);
  });
}

/** Reads the URL, then keeps the puzzles and the URL in step with every change. Runs once. */
function run() {
  const search = linkSearch();
  const params = new URLSearchParams(search);
  const parsed = parseScrambleSearch(search, WORD_LIST_IDS);
  if (!params.has('page') && navigator.language !== 'en-US') parsed.pageSize = 'a4';
  const linked = parsed.theme && parsed.theme !== SCRAMBLE_DEFAULTS.theme ? parsed.theme : null;
  const ticket = themeLoad;
  batch(() => {
    loadingTheme.value = linked;
    // Your own words aren't in the link: the box starts empty.
    if (parsed.theme === null) wordsText.value = '';
    settings.value = parsed;
  });
  if (linked) {
    void loadWordList(linked).then(
      (list) => {
        if (ticket !== themeLoad) return;
        batch(() => {
          wordsText.value = list.words.join('\n');
          if (!params.has('title') && settings.value.theme === linked) settings.value = { ...settings.value, title: list.title };
          loadingTheme.value = null;
        });
      },
      (error: unknown) => {
        if (ticket !== themeLoad) return;
        batch(() => {
          settings.value = { ...settings.value, theme: SCRAMBLE_DEFAULTS.theme };
          themeDidNotLoad(linked, error);
        });
      },
    );
  }

  let first = true;
  effect(() => {
    if (loadingTheme.value !== null || !ready.value) return runner.hold();
    runner.request(request(), { now: first });
    first = false;
  });
  effect(() => {
    if (settings.value.largePrint) void loadPreviewFont();
  });
  effect(() => {
    const failure = runner.failure.value;
    if (failure) toolError(failure, { puzzle: 'word scramble', seed: settings.peek().seed });
  });
  effect(() => {
    const results = runner.results.value;
    if (results && touched) announcement.value = `Puzzles updated. ${scrambleSummary(results.slice(0, 1), { total: results.length })}`;
  });
  syncUrl(settings, scrambleSearch, () => touched);
}

/** The state is no longer what the server HTML was drawn with (see late-island.tsx). */
export const moved = () => differs(settings.peek(), SCRAMBLE_DEFAULTS) || wordsText.peek() !== drawnWords || loadingTheme.peek() !== null || failedTheme.peek() !== null;

/** Each island calls this once mounted; state changes start when all three have (see islands.ts). */
export const start: (island: Island) => void = createIslandStart(run, started);

/** Changes settings (a visitor's change: written to the URL from now on). */
export function update(patch: Partial<ScrambleMakerSettings>) {
  touched = true;
  settings.value = { ...settings.value, ...patch };
}

export const setPerPage = (perPage: SheetCount) => update({ perPage });

let wordsTimer: ReturnType<typeof setTimeout> | undefined;
let cluesTimer: ReturnType<typeof setTimeout> | undefined;

/** Forgets a list under way or failed: the words on screen are the ones to use. */
export function keepWords() {
  themeLoad++;
  batch(() => {
    loadingTheme.value = null;
    failedTheme.value = null;
  });
}

/** The visitor typed in the word list: the words are now their own. */
export function setWordsText(text: string) {
  touched = true;
  keepWords();
  batch(() => {
    wordsText.value = text;
    if (settings.value.theme !== null) settings.value = { ...settings.value, theme: null };
    wordsSettled.value = false;
  });
  clearTimeout(wordsTimer);
  wordsTimer = setTimeout(settleWords, SETTLE_MS);
}

export function settleWords() {
  clearTimeout(wordsTimer);
  wordsSettled.value = true;
}

export function setClues(text: string) {
  cluesSettled.value = false;
  update({ clues: text });
  clearTimeout(cluesTimer);
  cluesTimer = setTimeout(settleClues, SETTLE_MS);
}

export function settleClues() {
  clearTimeout(cluesTimer);
  cluesSettled.value = true;
}

export function setHint(hint: ScrambleHint) {
  settleClues();
  // With your own words the clue box starts with a line for each.
  const template = hint === 'clue' && settings.value.theme === null ? { clues: clueTemplate(check.value.valid, settings.value.clues.split(/\r?\n/)).join('\n') } : {};
  update({ hint, ...template });
}

export function chooseTheme(id: string) {
  if (id === '') {
    keepWords();
    return update({ theme: null });
  }
  const theme = themes.value.find((t) => t.id === id);
  if (!theme) return;
  if (settings.value.theme === null && words.value.length > 0) {
    pendingTheme.value = theme;
    return;
  }
  void applyTheme(theme);
}

export async function applyTheme(theme: WordListInfo) {
  pendingTheme.value = null;
  const ticket = ++themeLoad;
  batch(() => {
    if (loadingTheme.peek() !== null && loadingTheme.peek() === settings.peek().theme) settings.value = { ...settings.value, theme: SCRAMBLE_DEFAULTS.theme };
    loadingTheme.value = theme.id;
    failedTheme.value = null;
  });
  let list: string[];
  try {
    list = await loadWordListWords(theme.id);
  } catch (error) {
    if (ticket === themeLoad) themeDidNotLoad(theme.id, error);
    return;
  }
  if (ticket !== themeLoad) return;
  const previous = themes.value.find((t) => t.id === settings.value.theme);
  const title = settings.value.title;
  const keepTitle = title !== '' && title !== previous?.title && title !== SCRAMBLE_DEFAULTS.title;
  batch(() => {
    wordsText.value = list.join('\n');
    update({ theme: theme.id, ...(keepTitle ? {} : { title: theme.title }) });
    wordsSettled.value = true;
    loadingTheme.value = null;
  });
}

export const cancelTheme = () => (pendingTheme.value = null);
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
        kind: 'scramble',
        results,
        perPage: s.perPage,
        hint: s.hint,
        ...(clues.peek() && { clues: clues.peek() }),
        answerLines: s.answerLines,
        pageSize: s.pageSize,
        includeAnswerPage: s.answerPage,
        largePrint: s.largePrint,
        ...(s.title && { title: s.title }),
        ...(s.credit !== null && { credit: s.credit }),
      },
      pdfFileName(s.title),
    );
  } catch (error) {
    exportError.value = toolError(error, { puzzle: 'word scramble', seed: settings.peek().seed });
  } finally {
    downloading.value = false;
  }
}

export const { print, printing } = createPrint(output, () => [settings.peek(), wordsText.peek()]);
