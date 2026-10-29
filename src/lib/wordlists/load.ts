/*
 * One word list's words, fetched on demand: each list file is its own small chunk, so a
 * page downloads only the theme the visitor picks. The lists were validated at build time
 * (catalog.ts).
 */
const words = import.meta.glob<string[]>('/data/wordlists/*.json', { import: 'words' });
// The same files (and chunks): only the field differs.
const titles = import.meta.glob<string>('/data/wordlists/*.json', { import: 'title' });

/** Every list's id (file name), known without loading any list. */
export const WORD_LIST_IDS: readonly string[] = Object.keys(words).map((path) => path.replace(/^.*\/([^/]+)\.json$/, '$1'));

export async function loadWordListWords(id: string): Promise<string[]> {
  const load = words[`/data/wordlists/${id}.json`];
  if (!load) throw new Error(`No word list "${id}".`);
  return [...(await load())];
}

/** A list's title and words, as the book builder needs them (its puzzles are titled after the list). */
export async function loadWordList(id: string): Promise<{ title: string; words: string[] }> {
  const path = `/data/wordlists/${id}.json`;
  if (!words[path] || !titles[path]) throw new Error(`No word list "${id}".`);
  const [title, list] = await Promise.all([titles[path](), words[path]()]);
  return { title, words: [...list] };
}
