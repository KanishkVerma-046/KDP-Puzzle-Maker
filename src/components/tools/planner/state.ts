import { computed, signal } from '@preact/signals';
import type { FrontMatter } from '@lib/book/plan';
import type { InkPaperId } from '@lib/kdp';
import type { Units } from '@lib/tools/book';
import {
  addSection,
  calculatePlan,
  moveSection,
  parsePlannerSearch,
  PLANNER_DEFAULTS,
  plannerAnnouncement,
  plannerSearch,
  removeSection,
  sectionName,
  type PlannerSection,
} from '@lib/tools/planner';
import { createCalculatorState } from '../shared/calculator-state';

/*
 * State for the page count planner island: one module instance per page. Logic lives in
 * @lib/tools/planner; timing and URL sync in createCalculatorState. URL parameters carry a
 * `plan-` prefix because the planner is embedded in the hub page.
 */
const core = createCalculatorState({
  defaults: PLANNER_DEFAULTS,
  calculate: calculatePlan,
  announce: plannerAnnouncement,
  parse: parsePlannerSearch,
  search: plannerSearch,
});
const { settings, update } = core;

/** What happened to the section list ("Section 3 added."), for its own polite status. */
const listMessage = signal('');
/** The id of the element to focus after the list re-renders (a moved row's button, a new row's type). */
const pendingFocus = signal<string | null>(null);

const sections = computed(() => settings.value.sections);

function setSections(next: PlannerSection[], message: string, focus: string | null) {
  update({ sections: next });
  listMessage.value = message;
  pendingFocus.value = focus;
}

/** Ids of a section row's controls. */
export const sectionIds = (id: number) => ({
  row: `plan-s${id}`,
  type: `plan-s${id}-type`,
  count: `plan-s${id}-count`,
  perPage: `plan-s${id}-per-page`,
  solutions: `plan-s${id}-solutions`,
  up: `plan-s${id}-up`,
  down: `plan-s${id}-down`,
  remove: `plan-s${id}-remove`,
});

export const state = {
  ...core,
  sections,
  frontMatter: computed(() => settings.value.frontMatter),
  startOnRight: computed(() => settings.value.startOnRight),
  trim: computed(() => settings.value.trim),
  paper: computed(() => settings.value.paper),
  units: computed(() => settings.value.units),
  listMessage,
  pendingFocus,
  setTrim: (trim: string) => update({ trim }),
  setPaper: (paper: InkPaperId) => update({ paper }),
  setUnits: (units: Units) => update({ units }),
  setStartOnRight: (startOnRight: boolean) => update({ startOnRight }),
  setFront: (key: keyof FrontMatter, on: boolean) => update({ frontMatter: { ...settings.value.frontMatter, [key]: on } }),

  /** Changes one section. `typing` holds the count's error back until the input settles. */
  setSection(id: number, patch: Partial<Omit<PlannerSection, 'id'>>, { typing = false } = {}) {
    update({ sections: sections.value.map((s) => (s.id === id ? { ...s, ...patch } : s)) }, { typing });
  },

  add() {
    const next = addSection(sections.value, settings.value.trim);
    if (next.length === sections.value.length) return;
    const added = next.at(-1)!;
    setSections(next, `Section ${next.length} added: ${sectionName(next, next.length - 1).toLowerCase()}.`, sectionIds(added.id).type);
  },

  remove(id: number) {
    const list = sections.value;
    const index = list.findIndex((s) => s.id === id);
    const next = removeSection(list, id);
    if (index < 0 || next.length === list.length) return;
    // Focus moves to the row that took this one's place, or the one above when it was last.
    const neighbour = next[Math.min(index, next.length - 1)]!;
    const focus = next.length > 1 ? sectionIds(neighbour.id).remove : sectionIds(neighbour.id).type;
    setSections(next, `Section ${index + 1} removed. ${next.length} left.`, focus);
  },

  move(id: number, delta: -1 | 1) {
    const list = sections.value;
    const next = moveSection(list, id, delta);
    const to = next.findIndex((s) => s.id === id);
    if (to === list.findIndex((s) => s.id === id)) return;
    // Keep focus on the button that was pressed; at either end it is disabled, so use the other one.
    const ids = sectionIds(id);
    const atEnd = delta === -1 ? to === 0 : to === next.length - 1;
    const focus = atEnd ? (delta === -1 ? ids.down : ids.up) : delta === -1 ? ids.up : ids.down;
    setSections(next, `${sectionName(next, to)} moved to position ${to + 1} of ${next.length}.`, focus);
  },
};
