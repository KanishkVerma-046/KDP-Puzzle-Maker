import { batch, computed, effect, signal } from '@preact/signals';
import type { InkPaperId } from '@lib/kdp';
import {
  calculateSpine,
  parseSpineSearch,
  SPINE_DEFAULTS,
  spineAnnouncement,
  spineSearch,
  type SpineOutcome,
  type SpineSettings,
  type Units,
} from '@lib/tools/spine';

/*
 * State shared by the spine calculator's two islands (settings and result): one module
 * instance per page, so both read and write the same signals. Logic lives in
 * @lib/tools/spine; this file only holds state and timing.
 */

export const pages = signal(SPINE_DEFAULTS.pages);
export const paper = signal<InkPaperId>(SPINE_DEFAULTS.paper);
export const trim = signal(SPINE_DEFAULTS.trim);
export const units = signal<Units>(SPINE_DEFAULTS.units);

export const settings = computed<SpineSettings>(() => ({
  pages: pages.value,
  paper: paper.value,
  trim: trim.value,
  units: units.value,
}));

export const outcome = computed(() => calculateSpine(settings.value));

/**
 * False while the page count is being typed. Errors and announcements wait until it
 * settles (a pause, leaving the field, or changing another setting), so typing "120"
 * doesn't flash "KDP needs at least 24 pages" at "1".
 */
export const settled = signal(true);
/** Set once the visitor changes a setting; nothing is announced or written to the URL before that. */
let touched = false;
const SETTLE_MS = 600;
let settleTimer: ReturnType<typeof setTimeout> | undefined;

export function settle() {
  clearTimeout(settleTimer);
  settled.value = true;
}

export function setPages(value: string) {
  touched = true;
  pages.value = value;
  settled.value = false;
  clearTimeout(settleTimer);
  settleTimer = setTimeout(settle, SETTLE_MS);
}

export function setPaper(value: InkPaperId) {
  touched = true;
  paper.value = value;
  settle();
}

export function setTrim(value: string) {
  touched = true;
  trim.value = value;
  settle();
}

export function setUnits(value: Units) {
  touched = true;
  units.value = value;
  settle();
}

let lastResult = calculateSpine(SPINE_DEFAULTS) as Extract<SpineOutcome, { ok: true }>;

/** What the result panel shows: the live outcome, or the last result while an invalid count is being typed. */
export const shown = computed<SpineOutcome>(() => {
  const current = outcome.value;
  if (current.ok) {
    lastResult = current;
    return current;
  }
  return settled.value ? current : lastResult;
});

let lastAnnouncement = '';

/** Text for the polite live region: empty until the first change, then updated once input settles. */
export const announcement = computed(() => {
  const text = spineAnnouncement(outcome.value, units.value);
  if (!touched) return '';
  if (settled.value) lastAnnouncement = text;
  return lastAnnouncement;
});

let started = false;

/**
 * Called by each island on mount; only the first call runs. Restores the settings from
 * the URL, then mirrors every change back with replaceState so results can be shared.
 */
export function startUrlSync() {
  if (started) return;
  started = true;
  const fromUrl = parseSpineSearch(window.location.search);
  batch(() => {
    pages.value = fromUrl.pages;
    paper.value = fromUrl.paper;
    trim.value = fromUrl.trim;
    units.value = fromUrl.units;
  });
  effect(() => {
    const search = spineSearch(settings.value);
    if (!touched || search === window.location.search) return;
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${search}${window.location.hash}`);
  });
}
