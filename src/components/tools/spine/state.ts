import { calculateSpine, spineAnnouncement, spineSearch } from '@lib/tools/spine';
import { createBookState } from '../shared/book-state';

/*
 * State shared by the spine calculator's two islands (settings and result): one module
 * instance per page, so both read and write the same signals. Logic lives in
 * @lib/tools/spine; timing and URL sync in createBookState.
 */
export const state = createBookState({
  calculate: calculateSpine,
  announce: spineAnnouncement,
  search: spineSearch,
});

export const {
  announcement,
  outcome,
  pages,
  paper,
  settings,
  settle,
  settled,
  setPages,
  setPaper,
  setTrim,
  setUnits,
  shown,
  startUrlSync,
  trim,
  units,
} = state;
