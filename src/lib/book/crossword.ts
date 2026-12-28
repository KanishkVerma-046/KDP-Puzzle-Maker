import type { CrosswordResult } from '@lib/puzzles';
import { checkEntries, parseEntries, type CrosswordList } from '@lib/tools/crossword';
import type { JobItem } from '@lib/workers/protocol';
import { hash53 } from './hash';
import { jobLabel } from './labels';
import { BOOK_PLAN_LIMITS } from './plan';
import { withReplacements } from './replace';
import type { BookSpec, CrosswordSectionSpec } from './spec';

/*
 * A book's crossword sections (R31): the seller's "word, clue" lines, dealt to the
 * section's puzzles (every word once before any comes again), and each puzzle's job item.
 * A crossword's page is laid out from its grid, so the layout is given the finished
 * puzzles, each under a key that changes only when that puzzle would.
 */

/** The made puzzle of a key, once there is one. */
export type CrosswordLookup = (key: string) => CrosswordResult | undefined;

/** The last lists read: every puzzle's fit asks, and checking a long list isn't free. */
const lists = new Map<string, CrosswordList>();

/** The section's words and clues, and what stops them being used. */
export function crosswordList(section: CrosswordSectionSpec, largePrint = false): CrosswordList {
  const text = section.entries.join('\n');
  const key = `${largePrint}\n${text}`;
  let list = lists.get(key);
  if (!list) {
    if (lists.size >= BOOK_PLAN_LIMITS.sections * 2) lists.delete(lists.keys().next().value!);
    lists.set(key, (list = checkEntries(parseEntries(text), largePrint)));
  }
  return list;
}

/** The section's items as planned, before any "New puzzle". */
export function crosswordItems(section: CrosswordSectionSpec, words: readonly string[], bookSeed: number): Extract<JobItem, { kind: 'crossword' }>[] {
  const deck = `${bookSeed}/${section.id}-v${section.variant}-deck`;
  return Array.from({ length: section.count }, (_, i) => ({
    kind: 'crossword',
    label: jobLabel(section.id, i, section.variant),
    options: { words: [...words], count: Math.min(section.wordsPerPuzzle, words.length), deck: { seed: deck, index: i } },
  }));
}

export const crosswordKey = (bookSeed: number, item: JobItem): string => `${item.label}/${hash53(JSON.stringify([bookSeed, item])).toString(36)}`;

/** Every crossword section's items as the export makes them; null for other sections and unusable lists. */
export function crosswordSections(spec: BookSpec): (JobItem[] | null)[] {
  return spec.sections.map((section) => {
    if (section.type !== 'crossword') return null;
    const { errors, words } = crosswordList(section, spec.largePrint);
    return errors.length > 0 ? null : withReplacements({ ...spec, sections: [section] }, spec.seed, crosswordItems(section, words, spec.seed));
  });
}
