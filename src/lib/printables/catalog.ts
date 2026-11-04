import { loadWordLists } from '@lib/wordlists/catalog';
import { validatePrintableSet, type PrintableSet } from './sets';

/*
 * Every printable set, read and validated when the site builds (pages and the file
 * endpoints call this), so a bad set fails the build. Build time and tests only: never
 * import it from an island.
 */
const files = import.meta.glob<unknown>('/src/content/printables/*.json', { eager: true, import: 'default' });

const fileId = (path: string) => path.replace(/^.*\/([^/]+)\.json$/, '$1');

let cached: PrintableSet[] | null = null;

/** All sets, validated, in file name order. Throws on the first invalid file, listing its problems. */
export function printableSets(): PrintableSet[] {
  if (cached) return cached;
  const lists = new Map(loadWordLists().map((list) => [list.id, list.words.length]));
  cached = Object.entries(files)
    .map(([path, raw]) => validatePrintableSet(raw, fileId(path), lists))
    .sort((a, b) => a.id.localeCompare(b.id, 'en'));
  return cached;
}

export function printableSet(id: string): PrintableSet {
  const set = printableSets().find((s) => s.id === id);
  if (!set) throw new Error(`No printable set "${id}" (src/content/printables/${id}.json).`);
  return set;
}
