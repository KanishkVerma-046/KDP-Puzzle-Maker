import { CLUE_MAX, clueLine, gridForm, hasTypedText, splitClueLine } from '@lib/clues';
import { characterProblem, shortQuote } from '@lib/printable-text';
import { MAX_SCRAMBLE_LETTERS } from '@lib/puzzles/scramble/limits';
import { BLOCKLIST_STRICT } from '@lib/puzzles/wordsearch/blocklist';
import { normalizeWord } from '@lib/puzzles/wordsearch/normalize';
import { BOOK_LIMITS, defaultSection, newSectionId, type BookSpec, type ScrambleSectionSpec, type SectionSpec, type WordSearchSectionSpec } from './spec';
import type { WordSectionSpec } from './sections';

/*
 * Bulk word list import for the book builder (R10): pasted or loaded text becomes custom
 * word lists. Pure and bounded; docs/book.md "Importing words". Nothing is changed or
 * dropped quietly: every cell that isn't imported is listed by row with a reason, and
 * `planImport` only describes the change, so the page can show it before `applyImport`.
 */

export const IMPORT_LIMITS = {
  /** The largest file or pasted text read: far more than a book’s full lists need. */
  bytes: 1_000_000,
  rows: 20_000,
  /** Filled cells: every one is listed, imported or skipped, so this bounds the preview. */
  cells: 20_000,
} as const;

/** The longest a quoted field is searched for its closing quote. */
const QUOTED_MAX = 1000;

/** 'clues': one list in two columns, word and clue (R17). */
export type ImportLayout = 'list' | 'clues' | 'themes';

export interface ImportOptions {
  layout: ImportLayout;
  /**
   * 'list' and 'clues': a word search or word scramble section's id. Or a new section:
   * 'new' (word search) or 'new-scramble'; the themes layout takes only these, 'new' by default.
   */
  target: string;
  /** 'list' and 'clues': what happens to the words the section already has. */
  mode: 'add' | 'replace';
  /** Puzzles in each new section. */
  puzzles: number;
}

export interface SkippedRow {
  row: number;
  /** As in the file, shortened. */
  text: string;
  reason: string;
}

export type ImportChange = { kind: 'update'; before: SectionSpec; after: SectionSpec } | { kind: 'add'; after: SectionSpec };

export interface ImportPlan {
  ok: true;
  changes: ImportChange[];
  /** What gets imported, list by list: the words added, in order. */
  /** With clues, `clues[i]` is the clue of `words[i]`. */
  groups: { name: string; words: string[]; clues?: string[] }[];
  words: number;
  skipped: SkippedRow[];
  blankRows: number[];
  /** What the visitor should know before confirming. */
  notes: string[];
}

export type ImportResult = ImportPlan | { ok: false; message: string };

const TOO_LARGE = `This file is too large to import: the most is ${IMPORT_LIMITS.bytes / 1_000_000} MB.`;
const NOT_UTF8 = 'This file isn’t UTF-8 text, so its words can’t be read reliably. Save it as “CSV UTF-8” or UTF-8 plain text and choose it again.';

/** A file's bytes as text: UTF-8 only, byte order mark removed, accents composed. */
export function decodeImport(bytes: Uint8Array): { ok: true; text: string } | { ok: false; message: string } {
  if (bytes.length > IMPORT_LIMITS.bytes) return { ok: false, message: TOO_LARGE };
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3) {
    return { ok: false, message: 'This looks like a spreadsheet or zip file (such as .xlsx), not text. Save it as “CSV UTF-8” and choose that file.' };
  }
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return { ok: false, message: NOT_UTF8 };
  }
  if (text.includes('\0')) return { ok: false, message: NOT_UTF8 };
  return { ok: true, text: text.normalize('NFC') };
}

/** Where the quoted field opened at `open` closes: a quote followed by a delimiter, a line end or the end. */
function closingQuote(text: string, open: number, delimiters: string, lines: boolean): number {
  const end = Math.min(text.length, open + QUOTED_MAX);
  for (let i = open + 1; i < end; i++) {
    if (!lines && (text[i] === '\n' || text[i] === '\r')) return -1;
    if (text[i] !== '"') continue;
    if (text[i + 1] === '"') {
      i++;
      continue;
    }
    let after = i + 1;
    while (text[after] === ' ') after++;
    const next = text[after];
    return next === undefined || next === '\n' || next === '\r' || delimiters.includes(next) ? i : -1;
  }
  return -1;
}

/**
 * CSV rows (RFC 4180, leniently): `delimiters` are the characters that split fields. A
 * quote that opens a field and never closes it is ordinary text, as is one that doesn't
 * close on its line when `lines` is false (a word list: a stray pair would merge words).
 * A blank line is [''].
 */
export function parseRows(text: string, delimiters: string, lines = true): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  /** Nothing but white space in `field` so far, kept as it grows: trimming at each quote is quadratic. */
  let blank = true;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === '"' && blank) {
      const close = closingQuote(text, i, delimiters, lines);
      if (close >= 0) {
        field = text.slice(i + 1, close).replaceAll('""', '"');
        blank = field.trim() === '';
        i = close;
        while (text[i + 1] === ' ') i++;
        continue;
      }
    }
    if (delimiters.includes(ch)) {
      row.push(field);
      field = '';
      blank = true;
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      blank = true;
    } else {
      field += ch;
      if (blank) blank = ch.trim() === '';
    }
  }
  if (field !== '' || row.length > 0) rows.push([...row, field]);
  return rows;
}

const LINE_BREAK = /[\r\n]/;
const THEME_HEADINGS = ['theme', 'themes', 'title', 'category', 'section', 'topic'];
const WORD_HEADINGS = ['word', 'words'];
const CLUE_HEADINGS = ['clue', 'clues'];

/** A themed file's one delimiter, from its first line with any text: tab, else whichever of ; and , it has more of, quotes aside. */
function themeDelimiter(text: string): string {
  // Every other piece between quotes is outside them.
  const line = (/^.*\S.*$/m.exec(text)?.[0] ?? '')
    .split('"')
    .filter((_, i) => i % 2 === 0)
    .join('');
  if (line.includes('\t')) return '\t';
  return line.split(';').length > line.split(',').length ? ';' : ',';
}

/** The heading row's columns (-1: none), or null when these cells aren't a heading: words with themes, clues or both. */
function headingColumns(cells: readonly string[]): { theme: number; words: number[]; clue: number; names: string[] } | null {
  const names = cells.map((c) => c.trim());
  const lower = names.map((n) => n.toLowerCase());
  const theme = lower.findIndex((n) => THEME_HEADINGS.includes(n));
  const words = lower.flatMap((n, i) => (WORD_HEADINGS.includes(n) ? [i] : []));
  const clue = lower.findIndex((n) => CLUE_HEADINGS.includes(n));
  return (theme >= 0 || clue >= 0) && words.length > 0 ? { theme, words, clue, names } : null;
}

/** 'themes' or 'clues' when such a heading has rows under it; else one word list. */
export function detectLayout(text: string): ImportLayout {
  const head = text.slice(0, IMPORT_LIMITS.bytes).trimStart();
  const end = head.search(/[\r\n]/);
  if (end < 0 || !/\S/.test(head.slice(end))) return 'list';
  const line = head.slice(0, end);
  const heading = headingColumns(parseRows(line, themeDelimiter(line))[0] ?? []);
  return !heading ? 'list' : heading.theme >= 0 ? 'themes' : 'clues';
}

interface Cell {
  row: number;
  text: string;
}

const skip = (cell: Cell, reason: string): SkippedRow => ({ row: cell.row, text: shortQuote(cell.text), reason });
const plural = (n: number, word = 'word') => `${n} ${n === 1 ? word : `${word}s`}`;

/**
 * The cells that can go into one list, in order: each checked as the word search engine
 * and the PDF fonts will see it, without repeats of each other or of `existing`.
 */
function checkWords(cells: readonly Cell[], { size, scramble, largePrint, existing }: { size: number; scramble: boolean; largePrint: boolean; existing: readonly string[] }) {
  const words: string[] = [];
  const skipped: SkippedRow[] = [];
  /** Grid form to the row it came from; 0 for a word already in the list. */
  const seen = new Map<string, number>();
  for (const word of existing) {
    try {
      seen.set(normalizeWord(word).word, 0);
    } catch {
      // A word the builder already reports as unusable.
    }
  }
  for (const cell of cells) {
    const typed = cell.text;
    // The engine ignores white space, so two quoted lines would join into one word.
    if (LINE_BREAK.test(typed)) {
      skipped.push(skip(cell, 'has a line break inside quotes'));
      continue;
    }
    if (typed.length > BOOK_LIMITS.customWordLength) {
      skipped.push(skip(cell, `longer than ${BOOK_LIMITS.customWordLength} characters`));
      continue;
    }
    let grid: string;
    try {
      grid = normalizeWord(typed).word;
    } catch (error) {
      const bad = /contains "(.+?)"/su.exec((error as Error).message)?.[1];
      // A character outside the BMP comes back as half a pair: name the whole one.
      const whole = bad && /[\ud800-\udfff]/.test(bad) ? [...typed].find((c) => c.length > 1) : bad;
      skipped.push(skip(cell, whole ? `has “${whole}”: letters only (accents, spaces, hyphens and apostrophes are fine)` : 'too short: words need at least 3 letters'));
      continue;
    }
    const first = seen.get(grid);
    const problem = characterProblem('It', typed, largePrint, 'the book’s fonts');
    if (first !== undefined) skipped.push(skip(cell, first === 0 ? 'already in the list' : `the same word as row ${first}`));
    else if (BLOCKLIST_STRICT.some((b) => grid.includes(b))) skipped.push(skip(cell, 'on the blocklist'));
    else if (grid.length > size) skipped.push(skip(cell, scramble ? `${grid.length} letters; a scramble takes at most ${size}` : `${grid.length} letters, longer than the ${size} × ${size} grid`));
    else if (scramble && new Set(grid).size === 1) skipped.push(skip(cell, 'its letters are all the same, so it can’t be scrambled'));
    else if (problem) skipped.push(skip(cell, 'has a character the book’s fonts can’t print'));
    else if (existing.length + words.length >= BOOK_LIMITS.customWords) skipped.push(skip(cell, `the list is full (${BOOK_LIMITS.customWords} words)`));
    else {
      seen.set(grid, cell.row);
      words.push(typed);
    }
  }
  return { words, skipped };
}

/** Why this clue can't be used, or null. */
function clueProblem(clue: string, largePrint: boolean): string | null {
  if (!clue.trim()) return 'no clue for this word';
  if (LINE_BREAK.test(clue.trim())) return 'its clue has a line break inside quotes';
  if (clue.trim().length > CLUE_MAX) return `its clue is ${clue.trim().length} characters; the most is ${CLUE_MAX}`;
  return characterProblem('It', clue.trim(), largePrint) ? 'its clue has a character the book’s fonts can’t print' : null;
}

const tidy = (clue: string) => clue.replace(/\s+/g, ' ').trim();

/**
 * A row of a file with a clue column: its word and clue, or the reason it is skipped.
 * `extra` columns are the named ones that aren't imported.
 */
function clueRow(cells: readonly string[], at: number, columns: { theme: number; word: number; clue: number; names: readonly string[] }, largePrint: boolean): { word: Cell; clue: string; skipped: SkippedRow[] } | { skipped: SkippedRow[] } {
  const word = cells[columns.word] ?? '';
  const clue = cells[columns.clue] ?? '';
  const shown = { row: at, text: word || cells.find(Boolean) || '' };
  const width = Math.max(columns.names.length, columns.word + 1, columns.clue + 1, columns.theme + 1);
  if (cells.slice(width).some(Boolean)) return { skipped: [skip(shown, 'more cells than columns: put quotes around a clue that has commas')] };
  const skipped = cells.flatMap((text, column) =>
    !text || [columns.theme, columns.word, columns.clue].includes(column) || !columns.names[column] ? [] : [skip({ row: at, text }, `in the “${shortQuote(columns.names[column]!)}” column, which isn’t imported`)],
  );
  if (!word) return { skipped: [...skipped, skip(shown, 'no word in this row')] };
  const problem = clueProblem(clue, largePrint);
  if (problem) return { skipped: [...skipped, skip(shown, problem)] };
  return { word: { row: at, text: word }, clue: tidy(clue), skipped };
}

/** The clue lines a section already has, by the grid form of their word. */
function clueLines(section: WordSectionSpec | null): Map<string, string> {
  const lines = new Map<string, string>();
  for (const line of section?.clues ?? []) {
    const parts = splitClueLine(line);
    const form = parts && gridForm(parts.word);
    if (parts?.clue && form) lines.set(form, parts.clue);
  }
  return lines;
}

const isWordSearch = (s: SectionSpec): s is WordSearchSectionSpec => s.type === 'wordsearch';
const isWordSection = (s: SectionSpec): s is WordSectionSpec => s.type === 'wordsearch' || s.type === 'scramble';
const SCRAMBLE_NEW = 'new-scramble';

/** The fewest words a puzzle of the section takes. */
const leastWords = (section: WordSectionSpec) => (section.type === 'scramble' ? BOOK_LIMITS.scrambleWords.min : BOOK_LIMITS.words.min);
const kindName = (section: WordSectionSpec) => (section.type === 'scramble' ? 'word scramble' : 'word search');
/** The longest word the section takes, in letters. */
const longest = (section: WordSectionSpec) => (section.type === 'scramble' ? MAX_SCRAMBLE_LETTERS : section.gridSize);

/** A new custom section, set up like the book's first section of its kind. */
function newSection(spec: BookSpec, sections: readonly SectionSpec[], title: string, puzzles: number, target: string): WordSectionSpec {
  if (target === SCRAMBLE_NEW) {
    const { replaced: _, dividerLine: __, clues: ___, ...model } = spec.sections.find((s) => s.type === 'scramble') ?? defaultSection('scramble');
    return { ...model, hint: model.hint === 'clue' ? 'none' : model.hint, id: newSectionId(sections), variant: 0, count: puzzles, title, words: { source: 'custom', list: [] } };
  }
  // Replaced puzzles and the title page's line belong to the section, not to a copy of its settings.
  const { replaced: _, dividerLine: __, messages: ___, clues: ____, shape: _____, ...model } = spec.sections.find(isWordSearch) ?? defaultSection('wordsearch');
  return { ...model, id: newSectionId(sections), variant: 0, count: puzzles, title, words: { source: 'custom', list: [] } };
}

/** `section` holding `words`, taking fewer words a puzzle (never below the limit) when the list is shorter. */
function filled(section: WordSectionSpec, words: string[], notes: string[], name: string): WordSectionSpec {
  const next: WordSectionSpec = { ...section, words: { source: 'custom', list: words } };
  if (words.length >= section.wordsPerPuzzle || words.length < leastWords(section)) return next;
  notes.push(`${name} has ${plural(words.length)}, so its puzzles take ${words.length} words each instead of ${section.wordsPerPuzzle}.`);
  return { ...next, wordsPerPuzzle: words.length };
}

const lineCount = (n: number) => `${n} ${n === 1 ? 'line' : 'lines'}`;
/** Lines named in a note. */
const NAMED_LINES = 30;
const quoted = (lines: readonly string[]) =>
  `${lines.slice(0, NAMED_LINES).map((line) => `“${shortQuote(line)}”`).join(', ')}${lines.length > NAMED_LINES ? ` and ${lines.length - NAMED_LINES} more` : ''}`;

/**
 * The clue box after an import: every line already there stays where it is, but the lines of
 * a word that gets an imported clue give way to it (`replaced` lists those that held one).
 */
function mergeClues(lines: readonly string[], given: ReadonlyMap<string, string>, list: readonly string[]) {
  const out: string[] = [];
  const replaced: string[] = [];
  const placed = new Set<string>();
  for (const line of lines) {
    const parts = splitClueLine(line);
    const form = gridForm(parts ? parts.word : line) ?? '';
    const clue = given.get(form);
    if (clue === undefined) {
      out.push(line);
      continue;
    }
    if (parts?.clue) replaced.push(line);
    if (!placed.has(form)) out.push(clue);
    placed.add(form);
  }
  for (const word of list) {
    const form = gridForm(word) ?? '';
    const clue = given.get(form);
    if (clue !== undefined && !placed.has(form)) out.push(clue);
    placed.add(form);
  }
  return { lines: out, replaced };
}

type Empty = Pick<ImportPlan, 'changes' | 'groups' | 'skipped' | 'notes'>;

function planList(spec: BookSpec, rows: string[][], options: ImportOptions): Empty {
  const skipped: SkippedRow[] = [];
  const notes: string[] = [];
  const cells: Cell[] = [];
  const withClues = options.layout === 'clues';
  /** Row to clue, in a file with a clue column. */
  const typed = new Map<Cell, string>();
  const start = rows.findIndex((row) => row.some((c) => c.trim()));
  const found = withClues && start >= 0 ? headingColumns(rows[start]!) : null;
  const heading = found && found.clue >= 0 ? found : null;
  if (heading) notes.push(`Row ${start + 1} was read as the column headings: “${shortQuote(heading.names.filter(Boolean).join(', '))}”.`);
  let first = true;
  rows.forEach((row, i) => {
    if (withClues) {
      const trimmed = row.map((c) => c.trim());
      if (!trimmed.some(Boolean) || (heading && i === start)) return;
      const columns = { theme: heading?.theme ?? -1, word: heading?.words[0] ?? 0, clue: heading?.clue ?? 1, names: heading?.names ?? [] };
      const read = clueRow(trimmed, i + 1, columns, spec.largePrint);
      skipped.push(...read.skipped);
      if ('word' in read) {
        cells.push(read.word);
        typed.set(read.word, read.clue);
      }
      return;
    }
    const filledCells = row.map((c) => c.trim()).filter(Boolean);
    if (filledCells.length === 0) return;
    if (first && filledCells.length === 1 && WORD_HEADINGS.includes(filledCells[0]!.toLowerCase())) {
      skipped.push(skip({ row: i + 1, text: filledCells[0]! }, 'a column heading, not a word'));
    } else for (const text of filledCells) cells.push({ row: i + 1, text });
    first = false;
  });

  const index = spec.sections.findIndex((s) => s.id === options.target && isWordSection(s));
  const section = index >= 0 ? (spec.sections[index] as WordSectionSpec) : null;
  if (!section && spec.sections.length >= BOOK_LIMITS.sections) {
    return { changes: [], groups: [], skipped, notes: [`A book holds ${BOOK_LIMITS.sections} sections. Remove one, or import into a section that is there.`] };
  }
  const target = section ?? newSection(spec, spec.sections, defaultSection(options.target === SCRAMBLE_NEW ? 'scramble' : 'wordsearch').title, options.puzzles, options.target);
  const current = section?.words.source === 'custom' ? section.words.list : [];
  const existing = options.mode === 'add' ? current : [];
  const kept = options.mode === 'add' ? clueLines(section) : new Map<string, string>();
  // A clue for a word already listed without one is taken; the word isn't added twice.
  const unclued = new Map(existing.flatMap((word) => (withClues && !kept.has(gridForm(word) ?? '') ? [[gridForm(word) ?? '', word] as const] : [])));
  const forExisting: { word: string; clue: string }[] = [];
  const fresh = cells.filter((cell) => {
    const word = unclued.get(gridForm(cell.text) ?? '');
    if (word === undefined) return true;
    unclued.delete(gridForm(cell.text)!);
    forExisting.push({ word, clue: typed.get(cell)! });
    return false;
  });
  const checked = checkWords(fresh, { size: longest(target), scramble: target.type === 'scramble', largePrint: spec.largePrint, existing });
  for (const one of checked.skipped) {
    // Say which clue wins when the word already has one.
    const clued = withClues && one.reason === 'already in the list' && kept.has(gridForm(one.text) ?? '');
    skipped.push(clued ? { ...one, reason: 'already in the list; its clue there is kept' } : one);
  }
  if (checked.words.length === 0 && forExisting.length === 0) return { changes: [], groups: [], skipped, notes };
  // Accepted words come in row order, each the first of its row's text.
  const unused = new Set(typed.keys());
  const added = checked.words.map((word) => {
    const cell = [...unused].find((c) => c.text === word);
    if (cell) unused.delete(cell);
    return { word, clue: cell ? typed.get(cell)! : '' };
  });

  const list = [...existing, ...checked.words];
  const name = section ? `Section ${index + 1} (${section.title})` : 'The new section';
  if (section?.words.source === 'themes') notes.push(`${name} uses theme lists. Importing switches it to your own list.`);
  else if (current.length > 0 && options.mode === 'replace') notes.push(`This replaces the ${plural(current.length)} in ${name}.`);
  if (list.length < leastWords(target)) notes.push(`A ${kindName(target)} needs at least ${leastWords(target)} words; this list will have ${list.length}.`);
  let after: WordSectionSpec = section ? { ...section, words: { source: 'custom' as const, list } } : filled(target, list, notes, name);
  if (withClues) {
    const given = new Map([...forExisting, ...added].map(({ word, clue }) => [gridForm(word)!, clueLine(word, clue)]));
    const merged = mergeClues(options.mode === 'add' ? (section?.clues ?? []) : [], given, list);
    after = after.type === 'scramble' ? { ...after, hint: 'clue', clues: merged.lines } : { ...after, clues: merged.lines };
    if (merged.replaced.length > 0) notes.push(`The imported clues replace ${lineCount(merged.replaced.length)} from the clue box: ${quoted(merged.replaced)}.`);
    if (target.type === 'scramble') {
      if (!section || (section as ScrambleSectionSpec).hint !== 'clue') notes.push(`${name} will print its clues under the scrambled letters.`);
    } else if (!section?.clues) notes.push(`${name} will print clues instead of its word list.`);
    if (forExisting.length > 0) notes.push(`Adds clues for ${plural(forExisting.length)} already in the list.`);
    const clued = new Set(merged.lines.map((line) => (splitClueLine(line)?.clue ? gridForm(splitClueLine(line)!.word) : null)));
    const without = list.filter((word) => !clued.has(gridForm(word))).length;
    if (without > 0) notes.push(`${plural(without)} in the list will still have no clue. The book can’t be made until every word has one.`);
  } else if (section?.clues && (section.type !== 'scramble' || section.hint === 'clue')) {
    notes.push(`${name} prints clues: add a clue for each new word before making the book.`);
  }
  // Replacing the list starts the clues again: what goes is named, and Undo brings it back.
  if (options.mode === 'replace' && section?.clues && withClues) {
    const listed = new Set(current.map(gridForm));
    const gone = section.clues.filter((line) => hasTypedText(line, listed) && !(after.clues ?? []).includes(line));
    if (gone.length > 0) notes.push(`Replacing the list removes ${lineCount(gone.length)} from the clue box: ${quoted(gone)}.`);
  }
  if (section && list.length < section.wordsPerPuzzle && list.length >= leastWords(section)) {
    notes.push(`${name} takes ${section.wordsPerPuzzle} words a puzzle and will have ${list.length}: lower “Words per puzzle” after importing.`);
  }
  return {
    changes: [section ? { kind: 'update', before: section, after } : { kind: 'add', after }],
    groups: [{ name, words: [...forExisting, ...added].map((w) => w.word), ...(withClues && { clues: [...forExisting, ...added].map((w) => w.clue) }) }],
    skipped,
    notes,
  };
}

function planThemes(spec: BookSpec, rows: string[][], options: ImportOptions): Empty {
  const skipped: SkippedRow[] = [];
  const notes: string[] = [];
  const themes = new Map<string, { title: string; cells: Cell[] }>();
  const start = rows.findIndex((row) => row.some((c) => c.trim()));
  const found = start >= 0 ? headingColumns(rows[start]!) : null;
  const heading = found && found.theme >= 0 ? found : null;
  const clueColumn = heading && heading.clue >= 0 ? heading.clue : null;
  const typed = new Map<Cell, string>();
  if (heading) notes.push(`Row ${start + 1} was read as the column headings: “${shortQuote(heading.names.filter(Boolean).join(', '))}”.`);

  rows.forEach((row, i) => {
    const cells = row.map((c) => c.trim());
    if (!cells.some(Boolean) || (heading && i === start)) return;
    const at = i + 1;
    const themeColumn = heading?.theme ?? 0;
    const title = cells[themeColumn] ?? '';
    const words: Cell[] = [];
    if (clueColumn !== null) {
      const read = clueRow(cells, at, { theme: themeColumn, word: heading!.words[0]!, clue: clueColumn, names: heading!.names }, spec.largePrint);
      skipped.push(...read.skipped);
      if (!('word' in read)) return;
      words.push(read.word);
      typed.set(read.word, read.clue);
    } else cells.forEach((text, column) => {
      if (column === themeColumn || !text) return;
      const name = heading?.names[column];
      if (name && !heading.words.includes(column)) skipped.push(skip({ row: at, text }, `in the “${shortQuote(name)}” column, which isn’t imported`));
      else words.push({ row: at, text });
    });
    const refused = !title
      ? 'no theme in this row'
      : LINE_BREAK.test(title)
        ? 'the theme name has a line break inside quotes'
        : title.length > BOOK_LIMITS.sectionTitle
          ? `its theme name is longer than ${BOOK_LIMITS.sectionTitle} characters`
          : characterProblem('It', title, spec.largePrint)
            ? 'its theme name has a character the book’s fonts can’t print'
            : null;
    if (words.length === 0) {
      skipped.push(skip({ row: at, text: title }, 'a theme with no word'));
    } else if (refused) {
      for (const word of words) skipped.push(skip(word, refused));
    } else {
      const key = title.toLowerCase();
      const theme = themes.get(key) ?? { title, cells: [] };
      theme.cells.push(...words);
      themes.set(key, theme);
    }
  });

  const changes: ImportChange[] = [];
  const groups: ImportPlan['groups'] = [];
  const sections: SectionSpec[] = [...spec.sections];
  for (const { title, cells } of themes.values()) {
    const target = newSection(spec, sections, title, options.puzzles, options.target);
    const checked = checkWords(cells, { size: longest(target), scramble: target.type === 'scramble', largePrint: spec.largePrint, existing: [] });
    for (const one of checked.skipped) skipped.push(one);
    const refuse = (reason: string) => {
      for (const word of checked.words) skipped.push(skip(cells.find((c) => c.text === word)!, reason));
    };
    if (checked.words.length < leastWords(target)) {
      refuse(`the theme “${shortQuote(title)}” has only ${plural(checked.words.length, 'usable word')}; a section needs at least ${leastWords(target)}`);
    } else if (sections.length >= BOOK_LIMITS.sections) {
      refuse(`a book holds ${BOOK_LIMITS.sections} sections, so there is no room for the theme “${shortQuote(title)}”`);
    } else {
      let after = filled(target, checked.words, notes, `“${shortQuote(title)}”`);
      const clues = clueColumn === null ? null : checked.words.map((word) => typed.get(cells.find((c) => c.text === word)!)!);
      if (clues) after = { ...after, clues: checked.words.map((word, i) => clueLine(word, clues[i]!)), ...(after.type === 'scramble' && { hint: 'clue' as const }) };
      sections.push(after);
      changes.push({ kind: 'add', after });
      groups.push({ name: title, words: checked.words, ...(clues && { clues }) });
    }
  }
  return { changes, groups, skipped, notes };
}

/** What importing `text` would do to `spec`: nothing is changed until `applyImport`. Never throws. */
export function planImport(spec: BookSpec, text: string, options: ImportOptions): ImportResult {
  try {
    return plan(spec, text, options);
  } catch {
    return { ok: false, message: 'This couldn’t be read. Try a smaller or simpler list.' };
  }
}

function plan(spec: BookSpec, text: string, options: ImportOptions): ImportResult {
  if (text.length > IMPORT_LIMITS.bytes) return { ok: false, message: TOO_LARGE };
  const clean = text.replace(/^\uFEFF/, '').normalize('NFC');
  const themed = options.layout === 'themes';
  // Columns mean one delimiter; a plain list takes any of them.
  const columns = options.layout !== 'list';
  const rows = parseRows(clean, columns ? themeDelimiter(clean) : ',;\t', columns);
  if (rows.length > IMPORT_LIMITS.rows) {
    return { ok: false, message: `This has more than ${IMPORT_LIMITS.rows.toLocaleString('en-US')} rows, too many to import. Split it into smaller files.` };
  }
  let cells = 0;
  for (const row of rows) for (const cell of row) if (cell.trim()) cells++;
  if (cells > IMPORT_LIMITS.cells) {
    return { ok: false, message: `This has more than ${IMPORT_LIMITS.cells.toLocaleString('en-US')} words and other entries, too many to import. Split it into smaller files.` };
  }
  const planned = (themed ? planThemes : planList)(spec, rows, options);
  return {
    ok: true,
    ...planned,
    // Stable: rows in order, and a row's cells as they were met.
    skipped: planned.skipped.sort((a, b) => a.row - b.row),
    words: planned.groups.reduce((n, g) => n + g.words.length, 0),
    blankRows: rows.flatMap((row, i) => (row.some((c) => c.trim()) ? [] : [i + 1])),
  };
}

export function applyImport(spec: BookSpec, plan: Pick<ImportPlan, 'changes'>): BookSpec {
  let sections = spec.sections;
  for (const change of plan.changes) {
    sections = change.kind === 'add' ? [...sections, change.after] : sections.map((s) => (s.id === change.after.id ? change.after : s));
  }
  return { ...spec, sections };
}

/*
 * Undo works from the book as it was before the import and as the import left it
 * (`applied`, after anything fitted along with it), so only the import's own changes are
 * reversed. `undoBlocked` says when later work makes that impossible.
 */

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const byId = (spec: BookSpec) => new Map(spec.sections.map((s) => [s.id, s]));

/** Whether the visitor has since changed what the import made: undo would discard their work. */
export function undoBlocked(current: BookSpec, before: BookSpec, applied: BookSpec): boolean {
  const now = byId(current);
  const old = byId(before);
  let added = 0;
  for (const made of applied.sections) {
    const was = old.get(made.id);
    if (was && same(was, made)) continue;
    const is = now.get(made.id);
    if (!is || is.type !== made.type) return true;
    // An added section goes as a whole, so any change to it counts; a filled one only loses the words.
    if (!was) {
      if (!same(is, made)) return true;
      added++;
      // A puzzle replaced since is later work too: taking the words back would remake it.
    } else if (
      !same((is as WordSearchSectionSpec).words, (made as WordSearchSectionSpec).words) ||
      // Clues typed since an import that brought some would be lost with them.
      (!same((was as WordSearchSectionSpec).clues, (made as WordSearchSectionSpec).clues) && !same((is as WordSearchSectionSpec).clues, (made as WordSearchSectionSpec).clues)) ||
      !same(is.replaced, made.replaced)
    )
      return true;
  }
  // A book keeps at least one section.
  return added > 0 && added === current.sections.length;
}

/** `applied` with what fitting changed: an untouched added section as it now is, and the keys the import itself set. */
function refitted<T extends object>(before: T, applied: T, unfitted: T, fitted: T): T {
  const next = { ...applied };
  for (const key of Object.keys(applied) as (keyof T)[]) {
    if (!same(before[key], applied[key]) && same(unfitted[key], applied[key])) next[key] = fitted[key];
  }
  return next;
}

/**
 * The import's `applied` book after auto-fit turned `unfitted` into `fitted`: fitting is not
 * the visitor's own edit, so it must neither withdraw Undo nor be left behind by it.
 */
export function refitImport(before: BookSpec, applied: BookSpec, unfitted: BookSpec, fitted: BookSpec): BookSpec {
  const old = byId(before);
  const was = byId(unfitted);
  const now = byId(fitted);
  const sections = applied.sections.map((made) => {
    const start = old.get(made.id);
    const from = was.get(made.id);
    const to = now.get(made.id);
    if (!from || !to) return made;
    if (start) return refitted(start, made, from, to);
    return same(from, made) ? to : made;
  });
  return { ...applied, sections, solutions: refitted(before.solutions, applied.solutions, unfitted.solutions, fitted.solutions) };
}

/** `current` with each key the import changed, and nobody has changed since, back as it was. */
function revert<T extends object>(current: T, before: T, applied: T): T {
  const next = { ...current };
  for (const key of Object.keys(applied) as (keyof T)[]) {
    if (!same(before[key], applied[key]) && same(current[key], applied[key])) {
      // A key the import added goes altogether (clue mode is the key's presence).
      if (before[key] === undefined) delete next[key];
      else next[key] = before[key];
    }
  }
  return next;
}

/** Takes an import back: its new sections go, a filled one gets its words back; later edits stay. */
export function undoImport(current: BookSpec, before: BookSpec, applied: BookSpec): BookSpec {
  if (undoBlocked(current, before, applied)) return current;
  const old = byId(before);
  const made = byId(applied);
  const sections = current.sections.flatMap((section) => {
    const after = made.get(section.id);
    if (!after) return [section];
    const was = old.get(section.id);
    return was ? [revert(section, was, after)] : [];
  });
  return { ...current, sections, solutions: revert(current.solutions, before.solutions, applied.solutions) };
}
