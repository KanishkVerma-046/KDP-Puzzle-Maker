/**
 * Everything the site keeps in the visitor's browser. The Privacy and Cookies pages list
 * these entries, so code that stores something new adds it here first (a test fails on a
 * localStorage call in a file that doesn't use these keys). No cookies are set.
 */
export const STORAGE_KEYS = {
  theme: 'theme',
  wordSearchDraft: 'word-search-maker:draft',
  bookDraft: 'kpm-book-draft',
} as const;

export interface StoredItem {
  key: string;
  /** What it holds, as a sentence fragment for the policy pages. */
  holds: string;
  /** When it is written. */
  when: string;
}

export const BROWSER_STORAGE: StoredItem[] = [
  {
    key: STORAGE_KEYS.theme,
    holds: 'Light or dark, if you picked one with the theme switch',
    when: 'When you change the theme. Choosing “System” removes it.',
  },
  {
    key: STORAGE_KEYS.wordSearchDraft,
    holds: 'The words and title you typed into the word search maker',
    when: 'As you type, so they are still there next time.',
  },
  {
    key: STORAGE_KEYS.bookDraft,
    holds: 'Your book in the book builder: its settings, sections and any words you typed',
    when: 'As you edit, so your book is still there next time.',
  },
];
