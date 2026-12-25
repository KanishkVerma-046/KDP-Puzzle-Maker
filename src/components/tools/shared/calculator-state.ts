import { computed, effect, signal } from '@preact/signals';
import { differs } from '@components/generator/late-island';

/*
 * State for a live calculator: the settings as one signal, the outcome, input timing
 * and URL sync. createBookState (spine, cover) and the margin calculator build on it;
 * each tool's state.ts calls one of them once, so its islands share one set of signals.
 * Logic lives in @lib/tools.
 */

/** A calculation result: ok, or an error tied to the field that caused it. */
export type CalculatorOutcome = { ok: true } | { ok: false; field: string; message: string };

export interface CalculatorStateOptions<S extends object, O extends CalculatorOutcome> {
  defaults: S;
  calculate: (settings: S) => O;
  /** One line for the polite live region. */
  announce: (outcome: O, settings: S) => string;
  /** Reads the settings from a query string, quietly falling back to the defaults. */
  parse: (search: string) => S;
  /** The query string for the settings, given the current one ('' for none). */
  search: (settings: S, current: string) => string;
}

/** Errors and announcements wait for this pause in typing. */
const SETTLE_MS = 600;

export function createCalculatorState<S extends object, O extends CalculatorOutcome>({
  defaults,
  calculate,
  announce,
  parse,
  search,
}: CalculatorStateOptions<S, O>) {
  const settings = signal<S>(defaults);
  const outcome = computed(() => calculate(settings.value));

  /**
   * False while a text field is being typed in. Errors and announcements wait until it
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

  /** Changes settings. `typing` holds errors back until the input settles. */
  function update(patch: Partial<S>, { typing = false } = {}) {
    touched = true;
    settings.value = { ...settings.value, ...patch };
    if (!typing) return settle();
    settled.value = false;
    clearTimeout(settleTimer);
    settleTimer = setTimeout(settle, SETTLE_MS);
  }

  type Ok = Extract<O, { ok: true }>;
  let lastResult = calculate(defaults) as Ok;

  /** What the result shows: the live outcome, or the last result while an invalid value is being typed. */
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
    const text = announce(outcome.value, settings.value);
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
    settings.value = parse(window.location.search);
    effect(() => {
      const query = search(settings.value, window.location.search);
      if (!touched || query === window.location.search) return;
      window.history.replaceState(window.history.state, '', `${window.location.pathname}${query}${window.location.hash}`);
    });
  }

  /** The settings are no longer the ones the server HTML was drawn with (see late-island.tsx). */
  const moved = () => differs(settings.peek(), defaults);

  return { moved, settings, outcome, settled, shown, announcement, settle, update, startUrlSync };
}

export type CalculatorState<S extends object, O extends CalculatorOutcome> = ReturnType<
  typeof createCalculatorState<S, O>
>;
