import { loadWordLists } from '@lib/wordlists/catalog';
import { bySetOrder, orderClashes, validatePrintableSet, wordLetters, type PrintableSet } from './sets';

/*
 * Every printable set, read and validated when the site builds (pages and the file
 * endpoints call this), so a bad set fails the build. Build time and tests only: never
 * import it from an island.
 */
const files = import.meta.glob<unknown>('/src/content/printables/*.json', { eager: true, import: 'default' });

const fileId = (path: string) => path.replace(/^.*\/([^/]+)\.json$/, '$1');

let cached: PrintableSet[] | null = null;

/**
 * All sets, validated, by page and then `order`. Throws on the first invalid file, listing
 * its problems, or when two sets on one page share an order.
 */
export function printableSets(): PrintableSet[] {
  if (cached) return cached;
  const all = loadWordLists();
  const lists = new Map(all.map((list) => [list.id, list.words.length]));
  const letters = new Map(all.map((list) => [list.id, list.words.map(wordLetters)]));
  const sets = Object.entries(files).map(([path, raw]) => validatePrintableSet(raw, fileId(path), lists, letters));
  const clash = orderClashes(sets);
  if (clash.length > 0) throw new Error(`Printable sets share a card position:\n${clash.map((c) => `- ${c}`).join('\n')}`);
  cached = sets.sort(bySetOrder);
  return cached;
}

/** A page's sets in card order: its cards, and every list of them elsewhere (a hub's). */
export const setsForPage = (page: string): PrintableSet[] => printableSets().filter((set) => set.page === page);

export function printableSet(id: string): PrintableSet {
  const set = printableSets().find((s) => s.id === id);
  if (!set) throw new Error(`No printable set "${id}" (src/content/printables/${id}.json).`);
  return set;
}
