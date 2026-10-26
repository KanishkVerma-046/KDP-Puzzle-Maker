import { calculateCover, coverAnnouncement, coverSearch } from '@lib/tools/cover';
import { createBookState } from '../shared/book-state';

/*
 * State shared by the cover calculator's two islands (settings and result): one module
 * instance per page, so both read and write the same signals. Logic lives in
 * @lib/tools/cover; timing and URL sync in createBookState.
 */
export const state = createBookState({
  calculate: calculateCover,
  announce: coverAnnouncement,
  search: coverSearch,
});
