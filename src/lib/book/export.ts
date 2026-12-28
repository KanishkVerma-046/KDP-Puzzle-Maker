import type { SudokuDifficulty } from '@lib/puzzles';
import { slugify } from '@lib/tools/generator';
import type { JobItem } from '@lib/workers/protocol';
import { validateBookSpec, type BookSpec } from './spec';

/*
 * What the page needs around a book export, with no engine or PDF code: the file name, the
 * theme lists to load (the worker never fetches), and the progress the bar shows. The
 * export itself runs in the PDF worker (src/lib/workers/book-export.ts).
 */

/** "big-book-of-word-search-6x9.pdf": the title as a slug, then the trim. */
export const bookFileName = (spec: Pick<BookSpec, 'title' | 'trim'>): string => `${slugify(spec.title) || 'puzzle-book'}-${spec.trim}.pdf`;

/** The theme lists a spec's word search sections use, each once, from the validated spec (defaults filled in). */
export function bookThemeIds(input: unknown): string[] {
  const { spec } = validateBookSpec(input);
  return [...new Set(spec.sections.flatMap((s) => ((s.type === 'wordsearch' || s.type === 'scramble') && s.words.source === 'themes' ? s.words.themes : [])))];
}

export type BookExportPhase = 'puzzles' | 'pages';

export interface BookExportProgress {
  phase: BookExportPhase;
  /** Puzzles made or pages drawn so far, of `total`. */
  done: number;
  total: number;
  /** The whole export, from 0 to 1: both phases on one bar. */
  fraction: number;
  /** "Making puzzles 37 of 300", "Building pages 112 of 228". */
  message: string;
}

/**
 * Rough cost of each step in ms, from the T15b headless Chrome runs (docs/book.md): they
 * only split the bar between the phases, so a sudoku-heavy book spends more of it on puzzles.
 */
export const EXPORT_COSTS = {
  wordsearch: 9,
  sudoku: { easy: 4, medium: 6, hard: 12, expert: 28 } satisfies Record<SudokuDifficulty, number>,
  maze: 3,
  scramble: 1,
  fillin: 5,
  crossword: 10,
  /** Drawing one page. */
  page: 9,
  /** Saving, per page (pdf-lib's save at the end). */
  save: 1.5,
} as const;

/** How the bar is split: puzzles first, then drawing the pages, then saving (shown as the end of the pages phase). */
export interface ExportWeights {
  puzzles: number;
  pages: number;
  save: number;
}

export function exportWeights(items: readonly JobItem[], pages: number): ExportWeights {
  const puzzles = items.reduce((ms, item) => ms + (item.kind === 'sudoku' ? EXPORT_COSTS.sudoku[item.options.difficulty ?? 'medium'] : EXPORT_COSTS[item.kind]), 0);
  const draw = pages * EXPORT_COSTS.page;
  const save = pages * EXPORT_COSTS.save;
  const all = puzzles + draw + save || 1;
  return { puzzles: puzzles / all, pages: draw / all, save: save / all };
}

/** The progress after `done` of `total` steps of a phase. */
export function exportProgress(phase: BookExportPhase, done: number, total: number, weights: ExportWeights): BookExportProgress {
  const share = total === 0 ? 1 : done / total;
  const fraction = phase === 'puzzles' ? weights.puzzles * share : weights.puzzles + weights.pages * share;
  const message = phase === 'puzzles' ? `Making puzzles ${done} of ${total}` : `Building pages ${done} of ${total}`;
  return { phase, done, total, fraction: Math.min(1, fraction), message };
}
