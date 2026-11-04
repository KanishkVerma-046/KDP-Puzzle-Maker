import { defaultBookSpec, defaultSection, serializeSpec, validateBookSpec, type BookSpec } from './spec';

/*
 * Book presets (T19): ready-made starting books the builder opens from a link,
 * /book-builder?preset=<id>, such as the holiday printable pages' "Build a Christmas word
 * search book for KDP". A small typed registry: only these ids are accepted (anything else
 * in the URL is ignored), and each is an ordinary BookSpec, so the visitor edits it like any
 * book. Each preset lays out with no blocking issues (presets.test.ts).
 */

export const BOOK_PRESET_IDS = ['christmas', 'thanksgiving'] as const;
export type BookPresetId = (typeof BOOK_PRESET_IDS)[number];

export interface BookPreset {
  id: BookPresetId;
  /** How the builder names it: "the Christmas word search book". */
  name: string;
  spec: BookSpec;
}

const wordSearchBook = (title: string, subtitle: string, seed: number, count: number, themes: string[]): BookSpec => ({
  ...defaultBookSpec(),
  seed,
  title,
  subtitle,
  sections: [{ ...defaultSection('wordsearch', 's1'), count, gridSize: 15, wordsPerPuzzle: 15, difficulty: 'medium', words: { source: 'themes', themes } }],
});

const PRESETS: Record<BookPresetId, Omit<BookPreset, 'id'>> = {
  christmas: {
    name: 'the Christmas word search book',
    spec: wordSearchBook('Christmas Word Search', '60 Festive Puzzles with Solutions', 1225, 60, ['christmas', 'winter-holidays']),
  },
  thanksgiving: {
    name: 'the Thanksgiving word search book',
    spec: wordSearchBook('Thanksgiving Word Search', '40 Puzzles for the Holiday, with Solutions', 1126, 40, ['thanksgiving']),
  },
};

export const isBookPresetId = (id: string | null): id is BookPresetId => (BOOK_PRESET_IDS as readonly (string | null)[]).includes(id);

/** The preset, validated (a copy each call, so editing it never changes the registry); null for an unknown id. */
export function bookPreset(id: string | null): BookPreset | null {
  if (!isBookPresetId(id)) return null;
  const { spec, issues } = validateBookSpec(JSON.parse(serializeSpec(PRESETS[id].spec)));
  if (issues.length > 0) throw new Error(`Book preset "${id}": ${issues.map((i) => `${i.path}: ${i.message}`).join('; ')}`);
  return { id, name: PRESETS[id].name, spec };
}

/** The preset id in a query string (`?preset=christmas`), or null when there is none or it isn't known. */
export function presetFromSearch(search: string): BookPresetId | null {
  const id = new URLSearchParams(search).get('preset');
  return isBookPresetId(id) ? id : null;
}
