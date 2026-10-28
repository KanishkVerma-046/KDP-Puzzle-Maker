import { batch, computed, effect, signal } from '@preact/signals';
import { toolError, type ToolError } from '@components/generator/errors';
import { downloadPrintable, pdfStatus, prefetchPdf } from '@components/generator/pdf-download';
import { loadPreviewFont } from '@components/generator/preview-font';
import { createPuzzleRunner } from '@components/generator/puzzle-runner';
import { randomSeed } from '@components/generator/random-seed';
import { syncUrl } from '@components/generator/url-sync';
import type { Direction, WordSearchDifficulty, WordSearchResult } from '@lib/puzzles';
import { DIRECTIONS } from '@lib/puzzles/wordsearch/directions';
import { wordSearchPresets } from '@lib/puzzles/wordsearch/presets';
import {
  checkWordList,
  describeEngineError,
  gridLimit,
  MAKER_ANSWER_STYLE,
  pageSizeOptions,
  parseWordList,
  parseWordSearchSearch,
  pdfFileName,
  settingsForLevel,
  titleProblem,
  WORD_SEARCH_DEFAULTS,
  WORD_SEARCH_LIMITS,
  wordSearchJobItem,
  wordSearchSearch,
  wordSearchSummary,
  type WordSearchMakerSettings,
} from '@lib/tools/wordsearch';
import { loadWordListWords, WORD_LIST_IDS, type WordListInfo } from '@lib/wordlists';

/*
 * State shared by the word search maker’s three islands (settings, actions, preview): one
 * module instance per page. Logic lives in @lib/tools/wordsearch; generation runs in the
 * puzzle worker through the shared runner, PDFs in the PDF worker.
 */

const DRAFT_KEY = 'word-search-maker:draft';
/** Errors under the word list wait for this pause in typing. */
const SETTLE_MS = 600;

export const settings = signal<WordSearchMakerSettings>(WORD_SEARCH_DEFAULTS);
export const wordsText = signal('');
export const themes = signal<WordListInfo[]>([]);
/** A theme waiting for the visitor to confirm replacing the words they typed. */
export const pendingTheme = signal<WordListInfo | null>(null);
export const wordsSettled = signal(true);
export const runner = createPuzzleRunner('wordsearch');
export const downloading = signal(false);
export const exportError = signal<ToolError | null>(null);
/** One line for the polite live region, after the visitor’s first change. */
export const announcement = signal('');
export { pdfStatus };

let touched = false;
let started = false;
let settleTimer: ReturnType<typeof setTimeout> | undefined;

export const words = computed(() => parseWordList(wordsText.value));
export const check = computed(() => checkWordList(words.value, { size: settings.value.size }));
/** Words the word bank would list: the valid ones (the fit check needs their widths). */
const bankWords = computed(() => {
  const bad = new Set(check.value.errors.map((e) => e.word));
  return words.value.filter((w) => !bad.has(w));
});
export const limit = computed(() => {
  const s = settings.value;
  return gridLimit({ pageSize: s.pageSize, largePrint: s.largePrint, title: s.title, words: bankWords.value, answerPage: s.answerPage, credit: s.credit });
});
/**
 * The page size menu: Letter, A4, then the KDP trims, with any trim that can’t hold even a
 * 10 × 10 grid with these words disabled (the current one stays selectable).
 */
export const pageOptions = computed(() => {
  const s = settings.value;
  const fits = (pageSize: string) =>
    gridLimit({ pageSize, largePrint: s.largePrint, title: s.title, words: bankWords.value, answerPage: s.answerPage, credit: s.credit }) !== null;
  return pageSizeOptions().map((option) =>
    'options' in option ? { ...option, options: option.options.map((o) => ({ ...o, disabled: o.value !== s.pageSize && !fits(o.value) })) } : option,
  );
});
export const titleError = computed(() => {
  const s = settings.value;
  return titleProblem({ pageSize: s.pageSize, largePrint: s.largePrint, title: s.title, credit: s.credit });
});
export const directionsError = computed(() => (settings.value.directions.length === 0 ? 'Choose at least one direction.' : null));
/** Everything needed to make a puzzle is valid. */
export const ready = computed(() => {
  const lim = limit.value;
  return check.value.ok && lim !== null && settings.value.size <= lim && !titleError.value && !directionsError.value;
});
export const generationError = computed(() => {
  const failure = runner.failure.value;
  if (!failure) return null;
  const s = settings.value;
  const describeEngine = (message: string) => {
    const { title, message: text, words: items } = describeEngineError(message, { size: s.size });
    return { title, message: text, items };
  };
  return toolError(failure, { puzzle: 'word search', seed: s.seed, describeEngine, log: false });
});

const request = () => ({ seed: settings.value.seed, item: wordSearchJobItem(settings.value, words.value) });

/** Sets up the state for server rendering and hydration: the theme list and the page’s sample puzzle. */
export function init({ themeList, defaultWords, sample }: { themeList?: WordListInfo[]; defaultWords?: string[]; sample?: WordSearchResult }) {
  if (themeList && themes.value.length === 0) themes.value = themeList;
  if (defaultWords && wordsText.value === '') wordsText.value = defaultWords.join('\n');
  if (sample && !runner.result.value) runner.adopt({ seed: WORD_SEARCH_DEFAULTS.seed, item: wordSearchJobItem(WORD_SEARCH_DEFAULTS, defaultWords ?? sample.settings.words) }, sample);
}

function readDraft(): { words: string; title: string } | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    const draft = raw ? (JSON.parse(raw) as { words?: unknown; title?: unknown }) : null;
    return draft && typeof draft.words === 'string' && typeof draft.title === 'string' ? { words: draft.words, title: draft.title } : null;
  } catch {
    return null;
  }
}

function saveDraft() {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ words: wordsText.value, title: settings.value.title }));
  } catch {
    // Storage blocked or full: the draft is a convenience only.
  }
}

/** The islands that share this state; each calls start() with its name once mounted. */
export type Island = 'settings' | 'actions' | 'preview';
const ISLANDS: readonly Island[] = ['settings', 'actions', 'preview'];
const mounted = new Set<Island>();
/** If an island never mounts (a script failed), start anyway after this long. */
const START_FALLBACK_MS = 3000;
let fallback: ReturnType<typeof setTimeout> | undefined;

/**
 * Called by each island once mounted. State changes only after all three have hydrated:
 * an island hydrating after a change would keep the server-rendered DOM (Preact doesn't
 * patch a radio’s `checked` while hydrating), so every first render must match the HTML.
 */
export function start(island: Island) {
  mounted.add(island);
  if (ISLANDS.every((name) => mounted.has(name))) {
    clearTimeout(fallback);
    run();
  } else {
    fallback ??= setTimeout(run, START_FALLBACK_MS);
  }
}

/**
 * Reads the URL (settings, seed, theme), the visitor’s draft words and the default page
 * size for their language, then keeps the puzzle, the URL and the draft in step with
 * every change. Runs once.
 */
function run() {
  if (started) return;
  started = true;
  const params = new URLSearchParams(window.location.search);
  const parsed = parseWordSearchSearch(window.location.search, WORD_LIST_IDS);
  if (!params.has('page') && navigator.language !== 'en-US') parsed.pageSize = 'a4';

  const draft = readDraft();
  const custom = params.get('theme') === '' || (!params.has('theme') && draft !== null);
  if (custom) {
    parsed.theme = null;
    if (draft) {
      wordsText.value = draft.words;
      if (!params.has('title')) parsed.title = draft.title;
    }
  }
  settings.value = parsed;
  const theme = parsed.theme;
  if (theme && theme !== WORD_SEARCH_DEFAULTS.theme) void loadWordListWords(theme).then((list) => (wordsText.value = list.join('\n')));

  let first = true;
  effect(() => {
    if (!ready.value) return runner.hold();
    runner.request(request(), { now: first });
    first = false;
  });
  effect(() => {
    if (settings.value.largePrint) void loadPreviewFont();
  });
  // Keep the grid within what the page can hold.
  effect(() => {
    const lim = limit.value;
    if (lim !== null && settings.value.size > lim) settings.value = { ...settings.value, size: Math.max(WORD_SEARCH_LIMITS.minSize, lim) };
  });
  // Log each failed run once, with its seed (the message above is recomputed on every render).
  effect(() => {
    const failure = runner.failure.value;
    if (failure) toolError(failure, { puzzle: 'word search', seed: settings.peek().seed });
  });
  effect(() => {
    const result = runner.result.value;
    if (result && touched) announcement.value = `Puzzle updated. ${wordSearchSummary(result)}`;
  });
  effect(() => {
    if (touched && settings.value.theme === null) saveDraft();
    void wordsText.value;
  });
  syncUrl(settings, wordSearchSearch, () => touched);
}

/** Changes settings (a visitor’s change: written to the URL from now on). */
export function update(patch: Partial<WordSearchMakerSettings>) {
  touched = true;
  settings.value = { ...settings.value, ...patch };
}

/** The visitor typed in the word list: the words are now their own. */
export function setWordsText(text: string) {
  touched = true;
  batch(() => {
    wordsText.value = text;
    if (settings.value.theme !== null) settings.value = { ...settings.value, theme: null };
    wordsSettled.value = false;
  });
  clearTimeout(settleTimer);
  settleTimer = setTimeout(() => (wordsSettled.value = true), SETTLE_MS);
}

export function settleWords() {
  clearTimeout(settleTimer);
  wordsSettled.value = true;
}

/** Picks a theme from the menu: asks first if it would replace words the visitor typed. */
export function chooseTheme(id: string) {
  if (id === '') return update({ theme: null });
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
  const list = await loadWordListWords(theme.id);
  const previous = themes.value.find((t) => t.id === settings.value.theme);
  const title = settings.value.title;
  const keepTitle = title !== '' && title !== previous?.title && title !== WORD_SEARCH_DEFAULTS.title;
  batch(() => {
    wordsText.value = list.join('\n');
    update({ theme: theme.id, ...(keepTitle ? {} : { title: theme.title }) });
    wordsSettled.value = true;
  });
}

export const cancelTheme = () => (pendingTheme.value = null);

/** A difficulty: its directions and filler, and the grid moved into its size range. */
export function setLevel(level: WordSearchDifficulty) {
  const { size } = wordSearchPresets[level];
  const lim = limit.value ?? WORD_SEARCH_LIMITS.maxSize;
  const current = settings.value.size;
  const next = Math.min(Math.max(current, size.min), size.max, lim);
  update({ ...settingsForLevel(level), size: Math.max(WORD_SEARCH_LIMITS.minSize, next) });
}

export function toggleDirection(direction: Direction, on: boolean) {
  const set = new Set(settings.value.directions);
  if (on) set.add(direction);
  else set.delete(direction);
  update({ directions: DIRECTIONS.filter((d) => set.has(d)) });
}

export const newPuzzle = () => update({ seed: randomSeed() });

let warmed = false;
/** The first interaction with the tool: start loading the PDF code in the background. */
export function warm() {
  if (warmed) return;
  warmed = true;
  prefetchPdf();
}

export async function download() {
  const result = runner.result.value;
  if (!result || downloading.value) return;
  warm();
  const s = settings.value;
  downloading.value = true;
  exportError.value = null;
  try {
    await downloadPrintable(
      {
        kind: 'wordsearch',
        result,
        answerStyle: MAKER_ANSWER_STYLE,
        pageSize: s.pageSize,
        includeAnswerPage: s.answerPage,
        largePrint: s.largePrint,
        ...(s.title && { title: s.title }),
        ...(s.credit !== null && { credit: s.credit }),
      },
      pdfFileName(s.title),
    );
  } catch (error) {
    exportError.value = toolError(error, { puzzle: 'word search', seed: s.seed });
  } finally {
    downloading.value = false;
  }
}

export const print = () => window.print();
