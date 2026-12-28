import { batch, computed, effect, signal } from '@preact/signals';
import { clueTemplate } from '@lib/clues';
import { toolError, type ToolError } from '@components/generator/errors';
import { downloadPrintable, pdfStatus, prefetchPdf } from '@components/generator/pdf-download';
import { loadPreviewFont } from '@components/generator/preview-font';
import { createIslandStart, type Island } from '@components/generator/islands';
import { differs } from '@components/generator/late-island';
import { blocked, createPrint, runOutput, SEED_INVALID, SETTINGS_INVALID, whenDecided, type Output } from '@components/generator/output';
import { createPuzzleRunner } from '@components/generator/puzzle-runner';
import { randomSeed } from '@components/generator/random-seed';
import { linkSearch } from '@components/generator/link-search';
import { syncUrl } from '@components/generator/url-sync';
import { STORAGE_KEYS } from '@config/storage';
import type { Direction, WordSearchDifficulty, WordSearchResult } from '@lib/puzzles';
import { DIRECTIONS } from '@lib/puzzles/wordsearch/directions';
import { wordSearchPresets } from '@lib/puzzles/wordsearch/presets';
import { isShapeId, SHAPE_MIN_SIZE } from '@lib/puzzles/wordsearch/shapes';
import {
  checkWordList,
  cluesOn,
  cluesProblem,
  makerClues,
  describeEngineError,
  gridLimit,
  longestLine,
  shapeProblem,
  MAKER_ANSWER_STYLE,
  messageProblem,
  pageSizeOptions,
  parseWordList,
  parseWordSearchSearch,
  pdfFileName,
  settingsForLevel,
  themeGridLimit,
  themeWords,
  titleProblem,
  WORD_SEARCH_DEFAULTS,
  WORD_SEARCH_LIMITS,
  wordSearchJobItem,
  wordSearchSearch,
  wordSearchSummary,
  type WordSearchMakerSettings,
} from '@lib/tools/wordsearch';
import { loadWordListWords, WORD_LIST_IDS, type WordListInfo } from '@lib/wordlists';
import { loadWordList } from '@lib/wordlists/load';

/*
 * State shared by the word search maker’s three islands (settings, actions, preview): one
 * module instance per page. Logic lives in @lib/tools/wordsearch; generation runs in the
 * puzzle worker through the shared runner, PDFs in the PDF worker.
 */

const DRAFT_KEY = STORAGE_KEYS.wordSearchDraft;
/** Errors under the word list wait for this pause in typing. */
const SETTLE_MS = 600;

/** The words the server HTML was drawn with. */
let drawnWords = '';

export const settings = signal<WordSearchMakerSettings>(WORD_SEARCH_DEFAULTS);
export const wordsText = signal('');
export const themes = signal<WordListInfo[]>([]);
/** A theme waiting for the visitor to confirm replacing the words they typed. */
export const pendingTheme = signal<WordListInfo | null>(null);
export const wordsSettled = signal(true);
/** The theme whose list is on its way (its id), and the title of one that didn’t arrive. */
export const loadingTheme = signal<string | null>(null);
export const failedTheme = signal<string | null>(null);
/** Only the latest choice applies: a later theme, or the visitor’s own words, drop an earlier load. */
let themeLoad = 0;

/** Forgets a load under way or failed: the words on screen are the ones to use. */
export function keepWords() {
  themeLoad++;
  batch(() => {
    loadingTheme.value = null;
    failedTheme.value = null;
  });
}

const themeTitle = (id: string) => themes.peek().find((t) => t.id === id)?.title ?? id;

function themeDidNotLoad(id: string, error: unknown) {
  console.warn(`[word search] word list ${id} failed to load:`, error);
  batch(() => {
    loadingTheme.value = null;
    failedTheme.value = themeTitle(id);
  });
}
export const runner = createPuzzleRunner('wordsearch');
export const downloading = signal(false);
/** The seed field shows something that isn’t a seed. */
export const seedInvalid = signal(false);
export const exportError = signal<ToolError | null>(null);
/** One line for the polite live region, after the visitor’s first change. */
export const announcement = signal('');
export { pdfStatus };

let touched = false;
/** The message on this page came from the draft or went into it; a theme link's never did. */
let draftMessage = false;
/** The URL has been read (see islands.ts). */
const started = signal(false);
let settleTimer: ReturnType<typeof setTimeout> | undefined;

export const words = computed(() => parseWordList(wordsText.value));
/** The words the puzzle draws on: a theme's that are short enough for the grid; your own, all of them. */
const wordsInPlay = computed(() => (settings.value.theme === null ? words.value : themeWords(words.value, longestLine(settings.value))));
export const check = computed(() => {
  const { size, largePrint, shape, directions } = settings.value;
  return checkWordList(wordsInPlay.value, { size, largePrint, shape, directions });
});
/** Words the word bank would list: the valid ones (the fit check needs their widths). */
const bankWords = computed(() => {
  const bad = new Set(check.value.errors.map((e) => e.word));
  return wordsInPlay.value.filter((w) => !bad.has(w));
});
/** The largest grid `pageSize` holds: a theme may take fewer of its words, so it can go larger than its whole list. */
function limitOn(pageSize: WordSearchMakerSettings['pageSize']): number | null {
  const { theme, largePrint, title, answerPage, credit } = settings.value;
  const page = { pageSize, largePrint, title, answerPage, credit };
  // A theme's limit reads its whole list, so it doesn't move with the grid size.
  return theme === null ? gridLimit({ ...page, words: bankWords.value }) : themeGridLimit(page, words.value);
}
export const limit = computed(() => limitOn(settings.value.pageSize));
/**
 * The page size menu: Letter, A4, then the KDP trims, with any trim that can’t hold even a
 * 10 × 10 grid with these words disabled (the current one stays selectable).
 */
export const pageOptions = computed(() => {
  const s = settings.value;
  const fits = (pageSize: string) => limitOn(pageSize) !== null;
  return pageSizeOptions().map((option) =>
    'options' in option ? { ...option, options: option.options.map((o) => ({ ...o, disabled: o.value !== s.pageSize && !fits(o.value) })) } : option,
  );
});
export const titleError = computed(() => {
  const s = settings.value;
  return titleProblem({ pageSize: s.pageSize, largePrint: s.largePrint, title: s.title, credit: s.credit });
});
export const messageError = computed(() => messageProblem(settings.value, bankWords.value));
export const cluesError = computed(() => cluesProblem(settings.value, bankWords.value));
/** The clues to draw, in clue mode. */
export const clues = computed(() => makerClues(settings.value, words.value));
export const shapeError = computed(() => shapeProblem(settings.value, limit.value));
export const directionsError = computed(() => (settings.value.directions.length === 0 ? 'Choose at least one direction.' : null));
/** Everything needed to make a puzzle is valid. */
export const ready = computed(() => {
  const lim = limit.value;
  return check.value.ok && lim !== null && settings.value.size <= lim && !titleError.value && !directionsError.value && !messageError.value && !shapeError.value;
});
export const generationError = computed(() => {
  const failure = runner.failure.value;
  // A message refused at its field leaves the last run out of date: don't show its error beside it.
  if (!failure || messageError.value) return null;
  const s = settings.value;
  const describeEngine = (message: string) => {
    const { title, message: text, words: items } = describeEngineError(message, { size: s.size, shape: s.shape });
    return { title, message: text, items };
  };
  return toolError(failure, { puzzle: 'word search', seed: s.seed, describeEngine, log: false });
});

const request = () => ({ seed: settings.value.seed, items: [wordSearchJobItem(settings.value, wordsInPlay.value)] });

/** Whether Download and Print may use the puzzle on screen. */
export const output = computed<Output>(() => {
  if (!started.value) return { kind: 'pending', arriving: true };
  if (seedInvalid.value) return SEED_INVALID;
  const loading = loadingTheme.value;
  // The words on screen aren't the ones asked for yet: offer nothing, and say why.
  if (loading !== null) return { kind: 'blocked', reason: `Loading the ${themeTitle(loading)} list. Download and Print are ready once it arrives.`, arriving: true };
  if (failedTheme.value !== null) return blocked(`The ${failedTheme.value} list didn’t load, so there is nothing to download or print. See the message by the theme.`);
  // Clues aren't part of the puzzle, so they block the PDF without stopping generation.
  if (!ready.value || cluesError.value) return SETTINGS_INVALID;
  return runOutput(runner.status(request()), 'puzzle');
});

/** How many of the theme's words the puzzle shown uses, when it doesn't use them all; else null. */
export const themeShare = computed(() => {
  const result = runner.result.value;
  if (settings.value.theme === null || output.value.kind !== 'ready' || !result) return null;
  const used = result.placements.length;
  const total = words.value.length;
  return used < total ? { used, total } : null;
});

/** Sets up the state for server rendering and hydration: the theme list and the page’s sample puzzle. */
export function init({ themeList, defaultWords, sample }: { themeList?: WordListInfo[]; defaultWords?: string[]; sample?: WordSearchResult }) {
  if (themeList && themes.value.length === 0) themes.value = themeList;
  // Once only: every island calls this on each render, and an emptied box stays empty.
  if (defaultWords && drawnWords === '' && wordsText.value === '') wordsText.value = drawnWords = defaultWords.join('\n');
  if (sample && !runner.result.value) runner.adopt({ seed: WORD_SEARCH_DEFAULTS.seed, items: [wordSearchJobItem(WORD_SEARCH_DEFAULTS, defaultWords ?? sample.settings.words)] }, [sample]);
}

interface Draft {
  words: string;
  title: string;
  message?: string;
  clues?: string;
}
/** More than any clue box holds. */
const DRAFT_CLUES_MAX = 100_000;

function readDraft(): Draft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    const draft = raw ? (JSON.parse(raw) as { words?: unknown; title?: unknown; message?: unknown; clues?: unknown }) : null;
    return draft && typeof draft.words === 'string' && typeof draft.title === 'string'
      ? {
          words: draft.words,
          title: draft.title,
          ...(typeof draft.message === 'string' && { message: draft.message.slice(0, WORD_SEARCH_LIMITS.messageMax) }),
          ...(typeof draft.clues === 'string' && { clues: draft.clues.slice(0, DRAFT_CLUES_MAX) }),
        }
      : null;
  } catch {
    return null;
  }
}

/** With a theme chosen the kept words stay as they are; a changed or cleared message doesn't come back with them. */
function saveDraftMessage() {
  const draft = draftMessage ? readDraft() : null;
  if (!draft) return;
  try {
    const { words: kept, title, clues: keptClues } = draft;
    const { message } = settings.value;
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ words: kept, title, ...(message && { message }), ...(keptClues !== undefined && { clues: keptClues }) }));
  } catch {
    // As in saveDraft.
  }
}

function saveDraft() {
  draftMessage = true;
  try {
    const { title, message, clues: typed } = settings.value;
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ words: wordsText.value, title, ...(message && { message }), ...(typed !== undefined && { clues: typed }) }));
  } catch {
    // Storage blocked or full: the draft is a convenience only.
  }
}

/**
 * Reads the URL (settings, seed, theme), the visitor’s draft words and the default page
 * size for their language, then keeps the puzzle, the URL and the draft in step with
 * every change. Runs once.
 */
function run() {
  const search = linkSearch();
  const params = new URLSearchParams(search);
  const parsed = parseWordSearchSearch(search, WORD_LIST_IDS);
  if (!params.has('page') && navigator.language !== 'en-US') parsed.pageSize = 'a4';

  const draft = readDraft();
  const custom = params.get('theme') === '' || (!params.has('theme') && draft !== null);
  if (custom) {
    parsed.theme = null;
    if (draft) {
      wordsText.value = draft.words;
      if (!params.has('title')) parsed.title = draft.title;
      parsed.message = draft.message ?? '';
      if (draft.clues !== undefined) parsed.clues = draft.clues;
      draftMessage = true;
    }
  }
  // A theme from the link (?theme=christmas, as the printable pages send) brings its words and,
  // unless the link names a title, the theme's own title, as picking the theme does.
  const theme = parsed.theme;
  const linked = theme && theme !== WORD_SEARCH_DEFAULTS.theme ? theme : null;
  const ticket = themeLoad;
  batch(() => {
    loadingTheme.value = linked;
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
          // The words on screen are still the default theme's.
          settings.value = { ...settings.value, theme: WORD_SEARCH_DEFAULTS.theme };
          themeDidNotLoad(linked, error);
        });
      },
    );
  }

  let first = true;
  effect(() => {
    if (!ready.value) return runner.hold();
    runner.request(request(), { now: first });
    first = false;
  });
  effect(() => {
    if (settings.value.largePrint) void loadPreviewFont();
  });
  // Keep the grid within what the page can hold. Not while a list loads: the words on screen
  // aren't the ones asked for, and a linked size would be cut to what they allow (F-065).
  effect(() => {
    if (loadingTheme.value !== null) return;
    const lim = limit.value;
    const { shape } = settings.value;
    // A page too small for the shape keeps the size chosen: the shape field says what to change.
    if (lim !== null && shape && lim < SHAPE_MIN_SIZE[shape]) return;
    if (lim !== null && settings.value.size > lim) settings.value = { ...settings.value, size: Math.max(WORD_SEARCH_LIMITS.minSize, lim) };
  });
  // Log each failed run once, with its seed (the message above is recomputed on every render).
  effect(() => {
    const failure = runner.failure.value;
    if (failure) toolError(failure, { puzzle: 'word search', seed: settings.peek().seed });
  });
  effect(() => {
    const result = runner.result.value;
    if (result && touched) announcement.value = `Puzzle updated. ${wordSearchSummary(result, { clues: clues.peek() })}`;
  });
  effect(() => {
    // Read both before looking at `touched`: a restored draft must still be followed.
    const { theme } = settings.value;
    void wordsText.value;
    if (!touched) return;
    if (theme === null) saveDraft();
    else saveDraftMessage();
  });
  syncUrl(settings, wordSearchSearch, () => touched);
}

/** The state is no longer what the server HTML was drawn with (see late-island.tsx). */
export const moved = () =>
  differs(settings.peek(), WORD_SEARCH_DEFAULTS) || wordsText.peek() !== drawnWords || loadingTheme.peek() !== null || failedTheme.peek() !== null;

/** Each island calls this once mounted; state changes start when all three have (see islands.ts). */
export const start: (island: Island) => void = createIslandStart(run, started);

/** Changes settings (a visitor’s change: written to the URL from now on). */
export function update(patch: Partial<WordSearchMakerSettings>) {
  touched = true;
  settings.value = { ...settings.value, ...patch };
}

export const cluesSettled = signal(true);
let cluesTimer: ReturnType<typeof setTimeout> | undefined;
/** What was typed before clue mode was switched off, so switching it on again brings it back. */
let keptClues = '';

/** Clue mode on (one "word: " line for each word to start from) or off. */
export function setClueMode(on: boolean) {
  settleClues();
  if (!on) {
    keptClues = settings.value.clues ?? '';
    const { clues: _, ...rest } = settings.value;
    touched = true;
    settings.value = rest;
    return;
  }
  update({ clues: clueTemplate(words.value, keptClues.split(/\r?\n/)).join('\n') });
}

/** The visitor typed in the clue box: its errors wait for a pause, as the word list's do. */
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

/** Whether clue mode is in use (your own words, switched on). */
export const cluing = computed(() => cluesOn(settings.value));

/** The visitor typed in the word list: the words are now their own. */
export function setWordsText(text: string) {
  touched = true;
  keepWords();
  batch(() => {
    wordsText.value = text;
    if (settings.value.theme !== null) settings.value = { ...settings.value, theme: null };
    wordsSettled.value = false;
  });
  clearTimeout(settleTimer);
  settleTimer = setTimeout(() => (wordsSettled.value = true), SETTLE_MS);
}

export const messageSettled = signal(true);
let messageTimer: ReturnType<typeof setTimeout> | undefined;

/** The visitor typed the hidden message: its errors wait for a pause, as the word list’s do. */
export function setMessage(message: string) {
  messageSettled.value = false;
  update({ message });
  clearTimeout(messageTimer);
  messageTimer = setTimeout(settleMessage, SETTLE_MS);
}

export function settleMessage() {
  clearTimeout(messageTimer);
  messageSettled.value = true;
}

export function settleWords() {
  clearTimeout(settleTimer);
  wordsSettled.value = true;
}

/** Picks a theme from the menu: asks first if it would replace words the visitor typed. */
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
    // A linked theme whose list is still on its way is dropped: the words shown aren't its own.
    if (loadingTheme.peek() !== null && loadingTheme.peek() === settings.peek().theme) settings.value = { ...settings.value, theme: WORD_SEARCH_DEFAULTS.theme };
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
  const keepTitle = title !== '' && title !== previous?.title && title !== WORD_SEARCH_DEFAULTS.title;
  batch(() => {
    wordsText.value = list.join('\n');
    update({ theme: theme.id, ...(keepTitle ? {} : { title: theme.title }) });
    wordsSettled.value = true;
    loadingTheme.value = null;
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

/** A grid shape, or '' for the square: absent from the settings, as before shapes. */
export function setShape(shape: string) {
  touched = true;
  const { shape: _, ...rest } = settings.value;
  settings.value = isShapeId(shape) ? { ...rest, shape } : rest;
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
  if (downloading.value) return;
  warm();
  downloading.value = true;
  exportError.value = null;
  try {
    // Only what was made from the settings shown: wait for a run under way, stop if there is none.
    if (!(await whenDecided(output))) return;
    const result = runner.result.peek()!;
    const s = settings.value;
    await downloadPrintable(
      {
        kind: 'wordsearch',
        result,
        answerStyle: MAKER_ANSWER_STYLE,
        pageSize: s.pageSize,
        includeAnswerPage: s.answerPage,
        ...(clues.peek() && { clues: clues.peek() }),
        largePrint: s.largePrint,
        ...(s.title && { title: s.title }),
        ...(s.credit !== null && { credit: s.credit }),
      },
      pdfFileName(s.title),
    );
  } catch (error) {
    exportError.value = toolError(error, { puzzle: 'word search', seed: settings.peek().seed });
  } finally {
    downloading.value = false;
  }
}

export const { print, printing } = createPrint(output, () => [settings.peek(), wordsText.peek()]);
