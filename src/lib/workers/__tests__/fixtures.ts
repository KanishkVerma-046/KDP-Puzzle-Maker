import {
  deriveSeed,
  generateCrossword, generateMaze, generateFillin, generateScramble,
  generateSudoku,
  generateWordSearch,
  type Seed,
  type SudokuDifficulty,
} from '@lib/puzzles';
import type { Job, JobEvent, JobItem, PuzzleResultByKind } from '../protocol';

export const WORDS = [
  'Lion', 'Tiger', 'Zebra', 'Giraffe', 'Monkey', 'Panda', 'Koala', 'Otter',
  'Rabbit', 'Turtle', 'Parrot', 'Badger', 'Beaver', 'Camel', 'Donkey',
];

export const wordSearchItem = (label: string, size = 12): JobItem => ({
  kind: 'wordsearch',
  label,
  options: { words: WORDS.slice(0, 10), size, directions: ['E', 'S', 'SE', 'NE'] },
});

export const sudokuItem = (label: string, difficulty: SudokuDifficulty = 'easy'): JobItem => ({
  kind: 'sudoku',
  label,
  options: { difficulty },
});

export const mazeItem = (label: string, cols = 10, rows = 12): JobItem => ({
  kind: 'maze',
  label,
  options: { cols, rows, algorithm: 'wilson' },
});

/** A maze the engine rejects (cols below the minimum). */
export const badMazeItem = (label: string): JobItem => ({
  kind: 'maze',
  label,
  options: { cols: 1, rows: 12, algorithm: 'wilson' },
});

export const mixedJob = (overrides: Partial<Job> = {}): Job => ({
  jobId: 'job-1',
  bookSeed: 'test-book',
  items: [wordSearchItem('ws-1'), sudokuItem('sudoku-1', 'medium'), mazeItem('maze-1')],
  ...overrides,
});

/** The 120-item benchmark: 50 word searches, 50 sudoku across difficulties, 20 mazes. */
export const bookJob = (): Job => {
  const difficulties: SudokuDifficulty[] = ['easy', 'medium', 'hard', 'expert'];
  const items: JobItem[] = [];
  for (let i = 1; i <= 50; i++) {
    items.push({
      kind: 'wordsearch',
      label: `wordsearch-${i}`,
      options: { words: WORDS, size: 15, directions: ['E', 'S', 'SE', 'NE'] },
    });
  }
  for (let i = 1; i <= 50; i++) {
    items.push(sudokuItem(`sudoku-${i}`, difficulties[(i - 1) % 4]));
  }
  for (let i = 1; i <= 20; i++) items.push(mazeItem(`maze-${i}`, 25, 32));
  return { jobId: 'book', bookSeed: 2026, items };
};

/** What calling the engine directly gives for one item of a book. */
export function direct(item: JobItem, bookSeed: Seed): PuzzleResultByKind[JobItem['kind']] {
  const seed = deriveSeed(bookSeed, item.label);
  switch (item.kind) {
    case 'wordsearch':
      return generateWordSearch({ ...item.options, seed });
    case 'sudoku':
      return generateSudoku({ ...item.options, seed });
    case 'maze':
      return generateMaze({ ...item.options, seed });
    case 'scramble':
      return generateScramble({ ...item.options, seed });
    case 'fillin':
      return generateFillin({ ...item.options, seed });
    case 'crossword':
      return generateCrossword({ ...item.options, seed });
  }
}

export const ofType = <T extends JobEvent['type']>(events: JobEvent[], type: T) =>
  events.filter((e): e is Extract<JobEvent, { type: T }> => e.type === type);
