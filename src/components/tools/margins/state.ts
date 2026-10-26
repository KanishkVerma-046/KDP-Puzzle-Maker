import { computed } from '@preact/signals';
import type { MarginProfile } from '@lib/kdp';
import type { Units } from '@lib/tools/book';
import {
  calculateMargins,
  MARGIN_DEFAULTS,
  marginAnnouncement,
  marginSearch,
  parseMarginSearch,
} from '@lib/tools/margins';
import { createCalculatorState } from '../shared/calculator-state';

/*
 * State for the margin calculator island: one module instance per page. Logic lives in
 * @lib/tools/margins; timing and URL sync in createCalculatorState. The URL parameters
 * carry a prefix (margin-trim, …) because the calculator sits inside a guide.
 */
const core = createCalculatorState({
  defaults: MARGIN_DEFAULTS,
  calculate: calculateMargins,
  announce: (outcome, settings) => marginAnnouncement(outcome, settings.units),
  parse: parseMarginSearch,
  search: marginSearch,
});
const { settings, update } = core;

export const state = {
  ...core,
  trim: computed(() => settings.value.trim),
  pages: computed(() => settings.value.pages),
  bleed: computed(() => settings.value.bleed),
  profile: computed(() => settings.value.profile),
  units: computed(() => settings.value.units),
  setTrim: (trim: string) => update({ trim }),
  setPages: (pages: string) => update({ pages }, { typing: true }),
  setBleed: (bleed: boolean) => update({ bleed }),
  setProfile: (profile: MarginProfile) => update({ profile }),
  setUnits: (units: Units) => update({ units }),
};
