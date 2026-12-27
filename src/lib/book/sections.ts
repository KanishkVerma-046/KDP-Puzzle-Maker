import { checkClues, type ClueMap } from '@lib/clues';
import type { SudokuDifficulty } from '@lib/puzzles';
import { DIFFICULTIES as SUDOKU_LEVELS } from '@lib/puzzles/sudoku/bands';
import { BLOCKLIST_GRID_ONLY, BLOCKLIST_STRICT } from '@lib/puzzles/wordsearch/blocklist';
import { blockedMessageProblem, clashInMessage, normalizeMessage } from '@lib/puzzles/wordsearch/message';
import { normalizeWord, normalizeWords } from '@lib/puzzles/wordsearch/normalize';
import { wordSearchPresets } from '@lib/puzzles/wordsearch/presets';
import { longestRun, SHAPE_MIN_SIZE, shapeCells, type ShapeId } from '@lib/puzzles/wordsearch/shapes';
import type { SectionSpec, SudokuSectionSpec, WordSearchSectionSpec } from './spec';

/*
 * What a section's settings mean puzzle by puzzle, shared by the layout (headings and fit
 * checks) and the generation plan (job items): which theme list a word search draws on,
 * and which level each sudoku of a mix gets. Rules in docs/book.md.
 */

/** A word list as the book needs it: its name (the puzzle's title) and words. */
export interface BookWordList {
  title: string;
  words: readonly string[];
}

export type WordLists = Readonly<Record<string, BookWordList>>;

/** The theme list id of word search `index` (0-based): the section's themes in rotation; null for a custom list. */
export function themeOf(section: WordSearchSectionSpec, index: number): string | null {
  const { words } = section;
  return words.source === 'themes' ? words.themes[index % words.themes.length]! : null;
}

/** The hidden message of word search `index`: the section's messages in turn; undefined without any. */
export const messageOf = (section: WordSearchSectionSpec, index: number): string | undefined => section.messages?.[index % section.messages.length];

/**
 * The section's clues by word, when it is in clue mode; null otherwise. Theme lists have no
 * clues, so only a section with its own list is ever in clue mode.
 */
export const cluesOf = (section: WordSearchSectionSpec): ClueMap | null =>
  section.words.source === 'custom' && section.clues ? checkClues(section.words.list, section.clues, false).map : null;

/** Whether no, some or all of the word search sections print clues (their how-to-play page follows). */
export function bookClueMode(sections: readonly SectionSpec[]): 'none' | 'some' | 'all' {
  const searches = sections.filter((s): s is WordSearchSectionSpec => s.type === 'wordsearch');
  const clued = searches.filter((s) => cluesOf(s) !== null).length;
  return clued === 0 ? 'none' : clued === searches.length ? 'all' : 'some';
}

/** The shape to make a section's grids in: its own, when the grid is large enough to show it. */
const drawnShape = ({ shape, gridSize }: WordSearchSectionSpec) => (shape && gridSize >= SHAPE_MIN_SIZE[shape] ? shape : undefined);

/** The longest word the section's grid can hold: its side, or in a shape its longest line. */
export function longestLine(section: WordSearchSectionSpec): number {
  const shape = drawnShape(section);
  return shape ? longestRun(shape, section.gridSize, wordSearchPresets[section.difficulty].directions) : section.gridSize;
}

/**
 * A theme list's words short enough for the section's grid: longer ones are left out (F-020).
 * The list itself where all fit, so those books are unchanged.
 */
const fitting = (words: readonly string[], size: number): readonly string[] => {
  const kept = words.filter((word) => normalizeWord(word).word.length <= size);
  return kept.length === words.length ? words : kept;
};

/** The words puzzle `index` draws from: its theme list's that fit the grid, or the custom list; null when the list isn't loaded. */
export function wordPool(section: WordSearchSectionSpec, index: number, lists: WordLists): readonly string[] | null {
  const theme = themeOf(section, index);
  if (theme === null) return section.words.source === 'custom' ? section.words.list : null;
  const list = lists[theme];
  return list ? fitting(list.words, longestLine(section)) : null;
}

/**
 * Each level's share of a sudoku section, as puzzle counts adding up to `count`: the
 * percentage of `count`, rounded down, then the leftover puzzles one each to the levels
 * with the largest remainders (ties: the easier level).
 */
export function levelCounts(difficulty: SudokuSectionSpec['difficulty'], count: number): Partial<Record<SudokuDifficulty, number>> {
  if (typeof difficulty === 'string') return { [difficulty]: count };
  const levels = SUDOKU_LEVELS.filter((l) => (difficulty[l] ?? 0) > 0);
  const exact = levels.map((l) => ((difficulty[l] ?? 0) * count) / 100);
  const counts = exact.map(Math.floor);
  let left = count - counts.reduce((a, b) => a + b, 0);
  const byRemainder = levels.map((_, i) => i).sort((a, b) => exact[b]! - counts[b]! - (exact[a]! - counts[a]!) || a - b);
  for (const i of byRemainder) {
    if (left === 0) break;
    counts[i]!++;
    left--;
  }
  return Object.fromEntries(levels.map((l, i) => [l, counts[i]!]));
}

/**
 * The level of each sudoku in a section, in generation order: the mix spread evenly
 * through the section. Puzzle i takes the level furthest behind its share at that point
 * (target × (i + 1) / count, less what it already has); ties go to the easier level. So
 * 25% each gives easy, medium, hard, expert, easy, … and 60/40 gives easy, medium, easy, …
 */
export function sudokuLevels(section: Pick<SudokuSectionSpec, 'difficulty' | 'count'>): SudokuDifficulty[] {
  const { difficulty, count } = section;
  if (typeof difficulty === 'string') return Array.from({ length: count }, () => difficulty);
  const targets = levelCounts(difficulty, count);
  const levels = SUDOKU_LEVELS.filter((l) => (targets[l] ?? 0) > 0);
  const given = new Map(levels.map((l) => [l, 0]));
  const order: SudokuDifficulty[] = [];
  for (let i = 0; i < count; i++) {
    let best: SudokuDifficulty | null = null;
    let lag = -Infinity;
    for (const level of levels) {
      const target = targets[level]!;
      if (given.get(level)! >= target) continue;
      const behind = (target * (i + 1)) / count - given.get(level)!;
      if (behind > lag + 1e-12) {
        best = level;
        lag = behind;
      }
    }
    order.push(best!);
    given.set(best!, given.get(best!)! + 1);
  }
  return order;
}

/** The levels a sudoku section uses, easiest first. */
export function sectionLevels({ difficulty }: Pick<SudokuSectionSpec, 'difficulty'>): SudokuDifficulty[] {
  return typeof difficulty === 'string' ? [difficulty] : SUDOKU_LEVELS.filter((l) => (difficulty[l] ?? 0) > 0);
}

export type WordSourceProblem =
  | { code: 'word-list-missing'; theme: string }
  /** `fitting`: `words` counts only those short enough for the grid. */
  | { code: 'word-list-too-short'; theme: string | null; words: number; fitting?: true }
  | { code: 'word-list-invalid'; message: string }
  /** In a shape, `longest` is its longest line. */
  | { code: 'word-too-long'; word: string; letters: number; shape?: ShapeId; longest?: number }
  | { code: 'shape-too-small'; shape: ShapeId; min: number }
  | { code: 'message-invalid'; line: number; message: string }
  | { code: 'clue-missing'; words: string[] }
  | { code: 'clue-invalid'; message: string }
  /** `room`: the letters every puzzle of the section can take. */
  | { code: 'message-too-long'; line: number; letters: number; room: number };

/**
 * The letters a section's hidden message may always have: the grid's cells less its longest
 * possible words (words that cross only leave more). Null while no list is loaded or usable.
 * Deliberately on the safe side, so no puzzle of a book can fail for its message.
 */
export function messageRoom(section: WordSearchSectionSpec, lists: WordLists): number | null {
  const count = section.words.source === 'themes' ? section.words.themes.length : 1;
  let most: number | null = null;
  for (let i = 0; i < count; i++) {
    const pool = wordPool(section, i, lists);
    if (!pool || pool.length < section.wordsPerPuzzle) continue;
    let lengths: number[];
    try {
      lengths = pool.map((word) => normalizeWord(word).word.length);
    } catch {
      return null;
    }
    const taken = lengths.sort((a, b) => b - a).slice(0, section.wordsPerPuzzle).reduce((a, b) => a + b, 0);
    most = Math.max(most ?? 0, taken);
  }
  const shape = drawnShape(section);
  const cells = shape ? shapeCells(shape, section.gridSize) : section.gridSize * section.gridSize;
  return most === null ? null : Math.max(0, cells - most);
}

/** The share of a shape's squares the words' letters can fill before puzzles often find no room. */
const TIGHT_SHAPE = 0.6;

/**
 * A shaped section whose words are many for it: its squares and the letters a puzzle's words
 * take on average. Null otherwise. Whether they fit is only known when a puzzle is made.
 */
export function tightShape(section: WordSearchSectionSpec, lists: WordLists): { cells: number; letters: number } | null {
  const shape = drawnShape(section);
  if (!shape) return null;
  const count = section.words.source === 'themes' ? section.words.themes.length : 1;
  const pool = Array.from({ length: count }, (_, i) => wordPool(section, i, lists) ?? []).flat();
  if (pool.length === 0) return null;
  let total: number;
  try {
    total = pool.reduce((sum, word) => sum + normalizeWord(word).word.length, 0);
  } catch {
    return null;
  }
  const letters = Math.round((total / pool.length) * section.wordsPerPuzzle);
  const cells = shapeCells(shape, section.gridSize);
  return letters > TIGHT_SHAPE * cells ? { cells, letters } : null;
}

/**
 * The words of a section's lists that also read along one of its messages, so a puzzle may
 * hold them twice: by message line, in list order. Nothing without messages.
 */
export function messageClashes(section: WordSearchSectionSpec, lists: WordLists): { line: number; words: string[] }[] {
  if (!section.messages) return [];
  const count = section.words.source === 'themes' ? section.words.themes.length : 1;
  const pool = [...new Set(Array.from({ length: count }, (_, i) => wordPool(section, i, lists) ?? []).flat())];
  return section.messages.flatMap((text, i) => {
    let letters: string;
    try {
      ({ letters } = normalizeMessage(text));
    } catch {
      return [];
    }
    const words = pool.filter((word) => {
      try {
        return clashInMessage(letters, normalizeWord(word).word) !== null;
      } catch {
        return false;
      }
    });
    return words.length > 0 ? [{ line: i + 1, words }] : [];
  });
}

function messageProblems(section: WordSearchSectionSpec, lists: WordLists): WordSourceProblem[] {
  if (!section.messages) return [];
  const room = messageRoom(section, lists);
  return section.messages.flatMap((text, i): WordSourceProblem[] => {
    const line = i + 1;
    let parsed;
    try {
      parsed = normalizeMessage(text);
    } catch (error) {
      return [{ code: 'message-invalid', line, message: (error as Error).message }];
    }
    const blocked = blockedMessageProblem(parsed, { strict: BLOCKLIST_STRICT, gridOnly: BLOCKLIST_GRID_ONLY });
    if (blocked) return [{ code: 'message-invalid', line, message: blocked }];
    const letters = parsed.letters.length;
    return room !== null && letters > room ? [{ code: 'message-too-long', line, letters, room }] : [];
  });
}

/**
 * What stops a word search section's lists making its puzzles: a theme list that isn't
 * loaded or known, a list (a theme's: its words that fit the grid) shorter than the words
 * per puzzle, a custom list the engine refuses (bad characters, duplicates), or a custom
 * word longer than the (square) grid. Each list is checked once.
 */
export function wordSourceProblems(section: WordSearchSectionSpec, lists: WordLists, largePrint = false): WordSourceProblem[] {
  const problems: WordSourceProblem[] = [];
  const shape = drawnShape(section);
  const room = longestLine(section);
  if (section.shape && !shape) problems.push({ code: 'shape-too-small', shape: section.shape, min: SHAPE_MIN_SIZE[section.shape] });
  const pools: { theme: string | null; words: readonly string[] }[] = [];
  if (section.words.source === 'custom') {
    try {
      normalizeWords(section.words.list);
      pools.push({ theme: null, words: section.words.list });
    } catch (error) {
      problems.push({ code: 'word-list-invalid', message: (error as Error).message });
    }
  } else {
    for (const theme of new Set(section.words.themes)) {
      const list = lists[theme];
      if (list) pools.push({ theme, words: list.words });
      else problems.push({ code: 'word-list-missing', theme });
    }
  }
  for (const { theme, words } of pools) {
    const usable = theme === null ? words : fitting(words, room);
    if (usable.length < section.wordsPerPuzzle) {
      problems.push({ code: 'word-list-too-short', theme, words: usable.length, ...(usable !== words && { fitting: true }) });
    }
    if (theme !== null) continue;
    const longest = words.map(normalizeWord).reduce((a, b) => (b.word.length > a.word.length ? b : a));
    if (longest.word.length > room) problems.push({ code: 'word-too-long', word: longest.display, letters: longest.word.length, ...(shape && { shape, longest: room }) });
  }
  problems.push(...messageProblems(section, lists));
  if (section.words.source === 'custom' && section.clues) {
    const { errors, missing } = checkClues(section.words.list, section.clues, largePrint, 'the book’s fonts');
    problems.push(...errors.map((message): WordSourceProblem => ({ code: 'clue-invalid', message })));
    if (missing.length > 0) problems.push({ code: 'clue-missing', words: missing });
  }
  return problems;
}
