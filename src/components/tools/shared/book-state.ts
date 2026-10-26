import { computed } from '@preact/signals';
import type { InkPaperId } from '@lib/kdp';
import { BOOK_DEFAULTS, parseBookSearch, type BookSettings, type Units } from '@lib/tools/book';
import { createCalculatorState } from './calculator-state';

/*
 * State for a book calculator (spine, cover): createCalculatorState over the four book
 * settings, with a signal and a setter for each, as BookFields expects. Each
 * calculator's state.ts calls createBookState once, so its settings and result islands
 * share one set of signals. Logic lives in @lib/tools.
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

export function createBookState<O extends BookOutcome>({ calculate, announce, search }: BookStateOptions<O>) {
  const state = createCalculatorState({
    defaults: BOOK_DEFAULTS,
    calculate,
    announce: (outcome, settings) => announce(outcome, settings.units),
    parse: parseBookSearch,
    search: (settings) => search(settings),
  });
  const { settings, update } = state;

  return {
    ...state,
    pages: computed(() => settings.value.pages),
    paper: computed(() => settings.value.paper),
    trim: computed(() => settings.value.trim),
    units: computed(() => settings.value.units),
    setPages: (pages: string) => update({ pages }, { typing: true }),
    setPaper: (paper: InkPaperId) => update({ paper }),
    setTrim: (trim: string) => update({ trim }),
    setUnits: (units: Units) => update({ units }),
  };
}

export type BookState = ReturnType<typeof createBookState>;
