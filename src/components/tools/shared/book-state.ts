import { batch, computed, effect, signal } from '@preact/signals';
import type { InkPaperId } from '@lib/kdp';
import { BOOK_DEFAULTS, parseBookSearch, type BookSettings, type Units } from '@lib/tools/book';

/*
 * State for a book calculator (spine, cover): the four settings as signals, the outcome,
 * input timing and URL sync. Each calculator's state.ts calls createBookState once, so
 * its settings and result islands share one set of signals. Logic lives in @lib/tools.
 */

/** A calculation result: ok, or an error tied to the field that caused it. */
export type BookOutcome = { ok: true } | { ok: false; field: 'pages' | 'paper'; message: string };

export interface BookStateOptions<O extends BookOutcome> {
  calculate: (settings: BookSettings) => O;
  /** One line for the polite live region. */
  announce: (outcome: O, units: Units) => string;
  /** Query string for the settings. */
  search: (settings: BookSettings) => string;
}

/** Errors and announcements wait for this pause in typing. */
const SETTLE_MS = 600;

export function createBookState<O extends BookOutcome>({ calculate, announce, search }: BookStateOptions<O>) {
  const pages = signal(BOOK_DEFAULTS.pages);
  const paper = signal<InkPaperId>(BOOK_DEFAULTS.paper);
  const trim = signal(BOOK_DEFAULTS.trim);
  const units = signal<Units>(BOOK_DEFAULTS.units);

  const settings = computed<BookSettings>(() => ({
    pages: pages.value,
    paper: paper.value,
    trim: trim.value,
    units: units.value,
  }));

  const outcome = computed(() => calculate(settings.value));

  /**
   * False while the page count is being typed. Errors and announcements wait until it
   * settles (a pause, leaving the field, or changing another setting), so typing "120"
   * doesn't flash "KDP needs at least 24 pages" at "1".
   */
  const settled = signal(true);
  /** Set once the visitor changes a setting; nothing is announced or written to the URL before that. */
  let touched = false;
  let settleTimer: ReturnType<typeof setTimeout> | undefined;

  function settle() {
    clearTimeout(settleTimer);
    settled.value = true;
  }

  function setPages(value: string) {
    touched = true;
    pages.value = value;
    settled.value = false;
    clearTimeout(settleTimer);
    settleTimer = setTimeout(settle, SETTLE_MS);
  }

  function setPaper(value: InkPaperId) {
    touched = true;
    paper.value = value;
    settle();
  }

  function setTrim(value: string) {
    touched = true;
    trim.value = value;
    settle();
  }

  function setUnits(value: Units) {
    touched = true;
    units.value = value;
    settle();
  }

  type Ok = Extract<O, { ok: true }>;
  let lastResult = calculate(BOOK_DEFAULTS) as Ok;

  /** What the result panel shows: the live outcome, or the last result while an invalid count is being typed. */
  const shown = computed<O>(() => {
    const current = outcome.value;
    if (current.ok) {
      lastResult = current as Ok;
      return current;
    }
    return settled.value ? current : lastResult;
  });

  let lastAnnouncement = '';

  /** Text for the polite live region: empty until the first change, then updated once input settles. */
  const announcement = computed(() => {
    const text = announce(outcome.value, units.value);
    if (!touched) return '';
    if (settled.value) lastAnnouncement = text;
    return lastAnnouncement;
  });

  let started = false;

  /**
   * Called by each island on mount; only the first call runs. Restores the settings from
   * the URL, then mirrors every change back with replaceState so results can be shared.
   */
  function startUrlSync() {
    if (started) return;
    started = true;
    const fromUrl = parseBookSearch(window.location.search);
    batch(() => {
      pages.value = fromUrl.pages;
      paper.value = fromUrl.paper;
      trim.value = fromUrl.trim;
      units.value = fromUrl.units;
    });
    effect(() => {
      const query = search(settings.value);
      if (!touched || query === window.location.search) return;
      window.history.replaceState(window.history.state, '', `${window.location.pathname}${query}${window.location.hash}`);
    });
  }

  return {
    pages,
    paper,
    trim,
    units,
    settings,
    outcome,
    settled,
    shown,
    announcement,
    settle,
    setPages,
    setPaper,
    setTrim,
    setUnits,
    startUrlSync,
  };
}

export type BookState = ReturnType<typeof createBookState>;
