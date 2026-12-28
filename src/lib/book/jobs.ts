import { mazeSizeOf } from '@lib/tools/maze';
import type { SudokuDifficulty } from '@lib/puzzles';
import { DIFFICULTIES as SUDOKU_LEVELS } from '@lib/puzzles/sudoku/bands';
import { wordSearchPresets } from '@lib/puzzles/wordsearch/presets';
import { SHAPE_MIN_THEME_WORDS } from '@lib/puzzles/wordsearch/shapes';
import type { JobItem, PuzzleItem, PuzzleKind } from '@lib/workers/protocol';
import { mazeShapeIssues, wordSourceIssues, type BookIssue, type BookLayout } from './layout';
import { withReplacements } from './replace';
import { messageOf, sudokuLevels, themeOf, wordPool, type WordLists } from './sections';
import type { BookSpec, SectionSpec } from './spec';

/*
 * The generation plan: one worker item per puzzle, labelled by its section's id, its
 * variant when above 0, and its place in the section ("s2-p17": section s2, puzzle 17 from
 * 1; "s2-v1-p17" after "New puzzles for this section"), so each puzzle's seed is
 * deriveSeed(bookSeed, label) and depends on nothing else in the book: moving, adding or
 * removing another section changes only the displayed numbers. Items come in
 * section order, then generation order. A section's puzzles go into its slots in that
 * order, except an 'easiest-first' sudoku section, which `bookOrder` sorts by the
 * results' ratings. Rules in docs/book.md.
 */

export interface BookJobSection {
  section: number;
  type: PuzzleKind;
  /** Index of the section's first item. */
  first: number;
  count: number;
  order: 'as-generated' | 'easiest-first';
}

export interface BookJobPlan {
  /** False when an issue stops the puzzles being made (a word list too short or missing). */
  ok: boolean;
  bookSeed: number;
  /** The worker job's items. */
  items: JobItem[];
  sections: BookJobSection[];
  issues: BookIssue[];
}

/**
 * The item label of puzzle `index` (from 0) of the section with id `sectionId`: 's2-p17',
 * or 's2-v1-p17' once the section has been given new puzzles (variant 1 and up).
 */
export const jobLabel = (sectionId: string, index: number, variant = 0): string => `${sectionId}${variant > 0 ? `-v${variant}` : ''}-p${index + 1}`;

/**
 * The deck a 4 × 4 section's puzzles share (T20b): seeded by the book seed, the section id
 * and its variant, so its first 288 puzzles all get different solution grids and a reroll
 * deals a new deck.
 */
export const sudokuDeckSeed = (bookSeed: number, sectionId: string, variant = 0): string => `${bookSeed}/${sectionId}/v${variant}`;

/**
 * The deal a word scramble section's puzzles share, one per list: each word is used before
 * any comes again. Seeded by the book seed, the section id and its variant.
 */
export const scrambleDeckSeed = (bookSeed: number, sectionId: string, variant: number, theme: string | null): string => `${bookSeed}/${sectionId}-v${variant}-deck-${theme ?? ''}`;

function sectionItems(section: SectionSpec, lists: WordLists, bookSeed: number): JobItem[] {
  const label = (i: number) => jobLabel(section.id, i, section.variant);
  switch (section.type) {
    case 'wordsearch': {
      const { directions, filler } = wordSearchPresets[section.difficulty];
      // A shape with a theme list: a puzzle whose words find no room takes one fewer, and so on,
      // never under SHAPE_MIN_THEME_WORDS. Squares and the seller's own words are never changed.
      const fewer = section.shape && section.words.source === 'themes' ? Array.from({ length: section.wordsPerPuzzle - SHAPE_MIN_THEME_WORDS }, (_, i) => section.wordsPerPuzzle - 1 - i) : null;
      return Array.from({ length: section.count }, (_, i) => {
        const message = messageOf(section, i);
        return {
          kind: 'wordsearch',
          label: label(i),
          // The pool and how many to take: the engine chooses with the puzzle's own seed.
          options: { words: wordPool(section, i, lists) ?? [], wordCount: section.wordsPerPuzzle, size: section.gridSize, directions, filler, ...(message && { message }), ...(section.shape && { shape: section.shape }), ...(fewer && { fallbackWordCounts: fewer }) },
        };
      });
    }
    case 'sudoku': {
      // 9 × 9 items name only the level, as before T20b; small grids add their size, 4 × 4 a deck place.
      const size = section.size ?? 9;
      const deck = size === 4 ? sudokuDeckSeed(bookSeed, section.id, section.variant) : null;
      return sudokuLevels(section).map((difficulty, i) => ({
        kind: 'sudoku',
        label: label(i),
        options: { difficulty, ...(size !== 9 && { size }), ...(deck !== null && { deck: { seed: deck, index: i } }) },
      }));
    }
    case 'scramble': {
      const themes = section.words.source === 'themes' ? section.words.themes.length : 1;
      return Array.from({ length: section.count }, (_, i) => {
        const words = [...(wordPool(section, i, lists) ?? [])];
        // Its place among the puzzles that take the same list.
        const deck = { seed: scrambleDeckSeed(bookSeed, section.id, section.variant, themeOf(section, i)), index: Math.floor(i / themes) };
        return { kind: 'scramble', label: label(i), options: { words, count: section.wordsPerPuzzle, deck } };
      });
    }
    case 'fillin':
      return Array.from({ length: section.count }, (_, i) => ({ kind: 'fillin', label: label(i), options: { size: section.size } }));
    case 'maze': {
      const { algorithm, endpoints, shape, cellStyle } = section;
      const size = mazeSizeOf({ ...section.size, cellStyle, rings: section.rings });
      return Array.from({ length: section.count }, (_, i) => ({ kind: 'maze', label: label(i), options: { cols: size.cols, rows: size.rows, algorithm, endpoints, ...(shape && { shape }), ...(cellStyle && { cellStyle }) } }));
    }
  }
}

/** Each section's place in the job's items (sections in book order, each one's puzzles in a row). */
export function jobSections(spec: BookSpec): BookJobSection[] {
  let first = 0;
  return spec.sections.map((section, s) => {
    const order = section.type === 'sudoku' ? section.order : 'as-generated';
    const placed: BookJobSection = { section: s, type: section.type, first, count: section.count, order };
    first += section.count;
    return placed;
  });
}

/** The item labels of a book's puzzles, in job order. */
export const jobLabels = (spec: BookSpec): string[] => spec.sections.flatMap((s) => Array.from({ length: s.count }, (_, i) => jobLabel(s.id, i, s.variant)));

/**
 * The worker job for a laid-out book (`layout.spec` is the validated spec), with the
 * word-list issues that would make items fail. Run it only when `ok`.
 */
export function planJobs(layout: BookLayout, { wordLists = {} }: { wordLists?: WordLists } = {}): BookJobPlan {
  const { spec } = layout;
  const items = withReplacements(spec, spec.seed, spec.sections.flatMap((section) => sectionItems(section, wordLists, spec.seed)));
  const sections = jobSections(spec);
  // A clue missing or too long stops the PDF, not the puzzles: clues never reach the engine.
  const issues = [...wordSourceIssues(spec, wordLists).filter((i) => !i.code.startsWith('clue')), ...mazeShapeIssues(spec)];
  return { ok: issues.length === 0, bookSeed: spec.seed, items, sections, issues };
}

const rank = (level: SudokuDifficulty) => SUDOKU_LEVELS.indexOf(level);

/**
 * Which item fills each puzzle position, per section: `order[section][index]` is an index
 * into the job's items (and `results`, in item order). As generated, position i takes the
 * section's item i. Easiest first sorts by level (the rating's band), then the rating's
 * score, then generation order; the slot labels stay with the positions, so the easiest
 * sudoku is "Puzzle 1" (or the section's first number) and its solution is labelled the same.
 */
export function bookOrder(plan: Pick<BookJobPlan, 'sections'>, results: readonly PuzzleItem[]): number[][] {
  return plan.sections.map(({ first, count, order }) => {
    const indices = Array.from({ length: count }, (_, i) => first + i);
    if (order !== 'easiest-first') return indices;
    // A replaced puzzle sorts as the one it replaced, so nothing moves (replace.ts).
    const rating = (i: number) => {
      const item = results[i]!;
      if (item.kind !== 'sudoku') throw new Error(`Item ${i + 1} is a ${item.kind}, not a sudoku.`);
      return item.replaces ?? item.result.rating;
    };
    return indices.sort((a, b) => rank(rating(a).difficulty) - rank(rating(b).difficulty) || rating(a).score - rating(b).score || a - b);
  });
}
