import { characterProblem, shortQuote } from './printable-text';
import { normalizeWord } from './puzzles/wordsearch/normalize';

/*
 * Clue mode (R17): the seller's clues for their own words, one line each as "word: clue".
 * A clue belongs to its word by name (never by position), so editing the list can't move a
 * clue to another word. The engine never sees clues: the grid is the one the words alone give.
 */

/** Longest clue, in characters. */
export const CLUE_MAX = 150;
/** Words a message lists by name. */
const NAMED = 30;

/** Clue of each word, by its grid form (ICECREAM). */
export type ClueMap = Readonly<Record<string, string>>;

export interface ClueCheck {
  map: ClueMap;
  /** Words (as typed) without a clue, in list order. */
  missing: string[];
  errors: string[];
  /** Words with a clue line that are not in the list. */
  unused: string[];
}

/** A word's grid form, or null when it isn't a usable word (the word list checks say why). */
export function gridForm(word: string): string | null {
  try {
    return normalizeWord(word).word;
  } catch {
    return null;
  }
}

/** "word: clue" (or a tab) → the two halves; null without a separator. Words never hold either. */
export function splitClueLine(line: string): { word: string; clue: string } | null {
  const at = line.search(/[:\t]/);
  if (at < 0) return null;
  return { word: line.slice(0, at).trim(), clue: line.slice(at + 1).replace(/\s+/g, ' ').trim().normalize('NFC') };
}

export const clueLine = (word: string, clue: string): string => `${word.trim()}: ${clue}`;

export function checkClues(words: readonly string[], lines: readonly string[], largePrint: boolean, fonts?: string): ClueCheck {
  const map: Record<string, string> = {};
  const errors: string[] = [];
  const unused: string[] = [];
  const listed = new Set(words.map(gridForm));
  lines.forEach((line, i) => {
    if (!line.trim()) return;
    const parts = splitClueLine(line);
    const form = parts ? gridForm(parts.word) : gridForm(line);
    if (!parts) {
      // A word on its own is simply a word without a clue yet.
      if (form === null || !listed.has(form)) errors.push(`Clue line ${i + 1} (“${shortQuote(line.trim())}”): write it as word: clue.`);
      return;
    }
    const { word, clue } = parts;
    if (!clue) return;
    if (form === null || !listed.has(form)) {
      unused.push(shortQuote(word));
      return;
    }
    const name = `The clue for “${shortQuote(word)}”`;
    if (map[form] !== undefined) errors.push(`“${shortQuote(word)}” has two clues: keep one.`);
    if (clue.length > CLUE_MAX) errors.push(`${name} is ${clue.length} characters; the most is ${CLUE_MAX}.`);
    const bad = characterProblem(name, clue, largePrint, fonts);
    if (bad) errors.push(bad);
    map[form] = clue;
  });
  const missing = words.filter((word) => {
    const form = gridForm(word);
    return form !== null && map[form] === undefined;
  });
  return { map, missing: missing.map((w) => w.trim()), errors, unused };
}

/** "Add a clue for “Apple” and “Pear”." */
export function missingClues(missing: readonly string[]): string {
  const quoted = missing.slice(0, NAMED).map((w) => `“${shortQuote(w)}”`);
  const named =
    missing.length > NAMED
      ? `${quoted.join(', ')} and ${missing.length - NAMED} more`
      : quoted.length > 1
        ? `${quoted.slice(0, -1).join(', ')} and ${quoted.at(-1)}`
        : quoted[0];
  return `Add a clue for ${named}.`;
}

/** A clue box line holding something the seller wrote: not blank, not a word still waiting for its clue. */
export function hasTypedText(line: string, listed: ReadonlySet<string | null>): boolean {
  const parts = splitClueLine(line);
  if (parts) return parts.clue !== '';
  const form = gridForm(line);
  return line.trim() !== '' && (form === null || !listed.has(form));
}

/**
 * What the clue box starts with: one line for each word, with its clue if one is there, then
 * every other line that holds typed text (clues for other words, second clues, notes).
 */
export function clueTemplate(words: readonly string[], lines: readonly string[]): string[] {
  const listed = new Set(words.map(gridForm));
  const used = new Set<number>();
  const rows = words.map((word) => {
    const form = gridForm(word);
    const at = lines.findIndex((line, i) => {
      const parts = splitClueLine(line);
      return !used.has(i) && !!parts?.clue && form !== null && gridForm(parts.word) === form;
    });
    if (at >= 0) used.add(at);
    return clueLine(word, at >= 0 ? splitClueLine(lines[at]!)!.clue : '');
  });
  return [...rows, ...lines.filter((line, i) => !used.has(i) && hasTypedText(line, listed))];
}
