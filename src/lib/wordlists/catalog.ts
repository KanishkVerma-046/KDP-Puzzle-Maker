import { validateWordList, type WordList, type WordListInfo } from './validate';

/*
 * Every word list, read and validated when the site builds: pages call this from their
 * frontmatter, so an invalid list fails the build. Never import it from an island (it
 * bundles every list); islands load one list's words with load.ts.
 */
const files = import.meta.glob<unknown>('/data/wordlists/*.json', { eager: true, import: 'default' });

const fileId = (path: string) => path.replace(/^.*\/([^/]+)\.json$/, '$1');

/** All lists, validated, sorted by title. Throws on the first invalid file, listing its problems. */
export function loadWordLists(): WordList[] {
  return Object.entries(files)
    .map(([path, raw]) => validateWordList(raw, fileId(path)))
    .sort((a, b) => a.title.localeCompare(b.title, 'en'));
}

/** The theme picker's entries: every list without its words. */
export function wordListIndex(): WordListInfo[] {
  return loadWordLists().map(({ id, title, audience, words }) => ({ id, title, audience, count: words.length }));
}
