import type { PdfFontId } from '@lib/pdf/fit';
import type { FontBytes, MazePackPuzzle, PackFontOptions, PrintablePackOptions, PrintablePackPuzzle, SudokuPackPuzzle } from '@lib/pdf';
import { exportPrintablePack, JUMBO_PRINT, printablePackFonts } from '@lib/pdf';
import { MAZE_MIN_CELL_IN } from '@lib/puzzles/maze/presets';
import { wordSearchPresets } from '@lib/puzzles/wordsearch/presets';
import { sheetLevelLabel } from '@lib/tools/sudoku';
import type { WordList } from '@lib/wordlists';
import { runJobNow } from '@lib/workers/run-now';
import type { JobItem } from '@lib/workers/protocol';
import {
  mazeRunLabel,
  mazeRunOf,
  printableDate,
  printablePuzzleLabel,
  printablePuzzlePages,
  setWords,
  sudokuIndexInSize,
  sudokuLevelOf,
  sudokuSizeOf,
  type PrintablePageSizeId,
  type MazeSet,
  type PrintableSet,
  type SudokuSet,
  type WordSearchSet,
} from './sets';

/*
 * A set's puzzles and PDFs, made in Node at build time with the makers' own code: the
 * puzzles through runJobNow (the worker's runJob), the PDF through the printable pack
 * renderer. Pure apart from the fonts the caller passes, so tests run it directly.
 */

type Lists = ReadonlyMap<string, Pick<WordList, 'title' | 'words'>>;

/** What a set's PDF shows: its puzzles (blank grids have none). */
export type PrintableContent =
  | { type: 'wordsearch'; puzzles: PrintablePackPuzzle[] }
  | { type: 'sudoku'; puzzles: SudokuPackPuzzle[] }
  | { type: 'maze'; puzzles: MazePackPuzzle[] }
  | { type: 'sudoku-blank' };

/** Word search job items: puzzle N from list N mod the count, a pool of its words (wordsPerPuzzle of them). */
function wordSearchJobItems(set: WordSearchSet, lists: Lists): JobItem[] {
  const preset = wordSearchPresets[set.difficulty];
  return Array.from({ length: set.puzzles }, (_, i) => {
    const id = set.wordLists[i % set.wordLists.length]!;
    const list = lists.get(id);
    if (!list) throw new Error(`Printable set "${set.id}": no word list "${id}".`);
    const words = setWords(set, list.words);
    return {
      kind: 'wordsearch',
      label: printablePuzzleLabel(i),
      options: {
        words,
        ...(words.length > set.wordsPerPuzzle && { wordCount: set.wordsPerPuzzle }),
        size: set.gridSize,
        directions: [...preset.directions],
        filler: preset.filler,
      },
    };
  });
}

/**
 * Sudoku job items: puzzle N at its run's level and size, seeded like the maker's puzzle N.
 * 9 × 9 items name only the level (as before T20b); 4 × 4 ones take consecutive places in
 * the set's deck ("<id>/deck"), so the set's 4 × 4 puzzles all have different solutions.
 */
const sudokuJobItems = (set: SudokuSet): JobItem[] =>
  Array.from({ length: set.puzzles }, (_, i) => {
    const size = sudokuSizeOf(set, i);
    return {
      kind: 'sudoku',
      label: printablePuzzleLabel(i),
      options: {
        difficulty: sudokuLevelOf(set, i),
        ...(size !== 9 && { size }),
        ...(size === 4 && { deck: { seed: `${set.id}/deck`, index: sudokuIndexInSize(set, i) } }),
      },
    };
  });

/** Maze job items: maze N from its run's size, algorithm and endpoints, seeded like the maker's maze N. */
const mazeJobItems = (set: MazeSet): JobItem[] =>
  Array.from({ length: set.puzzles }, (_, i) => {
    const { cols, rows, algorithm, endpoints } = mazeRunOf(set, i);
    return { kind: 'maze', label: printablePuzzleLabel(i), options: { cols, rows, algorithm, endpoints } };
  });

/** The job items that make a set's puzzles (none for blank grids). */
export function printableJobItems(set: PrintableSet, lists: Lists): JobItem[] {
  if (set.type === 'wordsearch') return wordSearchJobItems(set, lists);
  if (set.type === 'sudoku') return sudokuJobItems(set);
  if (set.type === 'maze') return mazeJobItems(set);
  return [];
}

/**
 * The set's puzzles. Word search: a single puzzle takes the set's puzzleTitle, a pack each
 * list's title. Sudoku: each puzzle with its level's label.
 */
export async function printableContent(set: PrintableSet, lists: Lists): Promise<PrintableContent> {
  if (set.type === 'sudoku-blank') return { type: 'sudoku-blank' };
  const results = await runJobNow({ jobId: set.id, bookSeed: set.seed, items: printableJobItems(set, lists) });
  const made = results.map((item, i) => {
    if (item?.type !== 'item' || item.kind !== set.type) {
      throw new Error(`Printable set "${set.id}": puzzle ${i + 1} could not be made${item?.type === 'item-error' ? `: ${item.message}` : ''}.`);
    }
    return item;
  });
  if (set.type === 'maze') {
    return {
      type: 'maze',
      puzzles: made.map((item, i) => {
        if (item.kind !== 'maze') throw new Error('unreachable');
        const run = mazeRunOf(set, i);
        return { result: item.result, level: mazeRunLabel(run), minCellSizeIn: MAZE_MIN_CELL_IN[run.squares] };
      }),
    };
  }
  if (set.type === 'sudoku') {
    return {
      type: 'sudoku',
      puzzles: made.map((item, i) => {
        if (item.kind !== 'sudoku') throw new Error('unreachable');
        return { result: item.result, level: sheetLevelLabel(sudokuLevelOf(set, i), sudokuSizeOf(set, i)) };
      }),
    };
  }
  return {
    type: 'wordsearch',
    puzzles: made.map((item, i) => {
      if (item.kind !== 'wordsearch') throw new Error('unreachable');
      const title = set.puzzles === 1 ? set.puzzleTitle : lists.get(set.wordLists[i % set.wordLists.length]!)!.title;
      return { result: item.result, title };
    }),
  };
}

const wordSearchAnswers = (set: WordSearchSet) => (set.answers === 'pages' ? ({ layout: 'pages' } as const) : ({ layout: 'key', perPage: set.answers } as const));

/** The pack options for a set on a page size (everything but fonts and metadata). */
export function printablePackOptions(set: PrintableSet, content: PrintableContent, pageSize: PrintablePageSizeId): PrintablePackOptions {
  const common = { pageSize, largePrint: set.largePrint };
  if (set.type === 'wordsearch' && content.type === 'wordsearch') {
    return { kind: 'wordsearch', ...common, puzzles: content.puzzles, numbered: set.puzzles > 1, answers: wordSearchAnswers(set), ...(set.jumbo && JUMBO_PRINT) };
  }
  if (set.type === 'sudoku' && content.type === 'sudoku') {
    return { kind: 'sudoku', ...common, puzzles: content.puzzles, perPage: set.perPage, heading: set.puzzleTitle, numbered: set.puzzles > 1 };
  }
  if (set.type === 'sudoku-blank') {
    return { kind: 'sudoku-blank', ...common, perPage: set.perPage, pages: printablePuzzlePages(set), heading: set.puzzleTitle };
  }
  if (set.type === 'maze' && content.type === 'maze') {
    return { kind: 'maze', ...common, puzzles: content.puzzles, perPage: set.perPage, heading: set.puzzleTitle, numbered: set.puzzles > 1 };
  }
  throw new Error(`Printable set "${set.id}": its content is ${content.type}, not ${set.type}.`);
}

/** The fonts a set's PDFs need. */
export function printableSetFonts(set: PrintableSet): PdfFontId[] {
  const common = { largePrint: set.largePrint, pageSize: 'letter' } as const;
  const options: PackFontOptions = set.type === 'wordsearch' ? { kind: 'wordsearch', ...common, answers: wordSearchAnswers(set) } : { kind: set.type, ...common };
  return printablePackFonts(options);
}

/** The set's PDF on one page size: puzzles, then the answers, with the set's title and description as metadata. */
export function printablePdf(set: PrintableSet, content: PrintableContent, pageSize: PrintablePageSizeId, fonts: FontBytes): Promise<Uint8Array> {
  return exportPrintablePack({
    ...printablePackOptions(set, content, pageSize),
    title: set.title,
    subject: set.description,
    fonts,
    creationDate: printableDate(set),
  });
}
