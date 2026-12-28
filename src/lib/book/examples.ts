import type { Cell, MazeResult, MazeSide, SudokuGridSize, WordSearchResult } from '@lib/puzzles';
import howToPlay from '../../content/book/how-to-play.json';
import type { PuzzleKind } from '@lib/workers/protocol';

/*
 * The how-to-play pages' copy and tiny worked examples. The copy is CC BY 4.0 and lives
 * in src/content/book/how-to-play.json (`reviewed: false` until the owner edits it). The
 * examples are written out by hand, not generated (page code never runs the engines), and
 * are drawn by the same renderers and guards as the book's puzzles.
 */

export interface HowToPlayCopy {
  heading: string;
  paragraphs: readonly string[];
  /** Under the example. */
  caption: string;
}

/** The sudoku box of a grid size, as the example shows it: its shape and digits, one missing (0), and that answer. */
export interface SudokuBoxExample {
  boxRows: number;
  boxCols: number;
  /** Row-major, 0 = the empty square. */
  digits: readonly number[];
  answer: number;
}

/** One box per grid size: 3 × 3 missing a 5, 2 × 3 (2 rows by 3 columns) missing a 5, 2 × 2 missing a 4. */
export const SUDOKU_BOX_EXAMPLES: Readonly<Record<SudokuGridSize, SudokuBoxExample>> = {
  9: { boxRows: 3, boxCols: 3, digits: [2, 7, 4, 9, 0, 1, 6, 3, 8], answer: 5 },
  6: { boxRows: 2, boxCols: 3, digits: [2, 6, 4, 0, 1, 3], answer: 5 },
  4: { boxRows: 2, boxCols: 2, digits: [3, 1, 0, 2], answer: 4 },
};

/** "3 × 3", "2 × 3". */
const boxName = (size: SudokuGridSize) => `${SUDOKU_BOX_EXAMPLES[size].boxRows} × ${SUDOKU_BOX_EXAMPLES[size].boxCols}`;
const fill = (template: string, values: Record<string, string | number>) => template.replace(/\{(\w+)\}/g, (all, key: string) => (key in values ? String(values[key]) : all));

/** Whether no, some or all of a book's word search sections print clues. */
export type ClueMode = 'none' | 'some' | 'all';

/**
 * A type's how-to-play copy. Sudoku's rule and caption follow the grid sizes the book uses
 * (largest first; T20b): one size names its box and digits ("every 3 × 3 box holds each
 * digit from 1 to 9"), several list each size's digits; the caption names the example box's
 * answer, from the largest size. A 9 × 9 book reads exactly as before. The sentence about the
 * solutions at the back (`solutionsCaption`) is printed only when the book has `solutions`.
 */
export function howToPlayCopy(type: PuzzleKind, sudokuSizes: readonly SudokuGridSize[] = [9], solutions = true, clues: ClueMode = 'none'): HowToPlayCopy {
  if (type === 'wordsearch') {
    const { solutionsCaption, caption, clues: clueCopy, ...page } = howToPlay.pages.wordsearch;
    // A clue book's first two paragraphs speak of clues, not a printed word list.
    const paragraphs = clues === 'none' ? page.paragraphs : [...clueCopy[clues], ...page.paragraphs.slice(2)];
    return { ...page, paragraphs, caption: solutions ? `${caption} ${solutionsCaption}` : caption };
  }
  if (type !== 'sudoku') {
    const { solutionsCaption, caption, ...page } = howToPlay.pages[type];
    return { ...page, caption: solutions ? `${caption} ${solutionsCaption}` : caption };
  }
  const { rules, caption, ...page } = howToPlay.pages.sudoku;
  const sizes = sudokuSizes.length > 0 ? [...sudokuSizes].sort((a, b) => b - a) : [9 as const];
  const largest = sizes[0]!;
  const rule =
    sizes.length === 1
      ? fill(rules.one, { box: boxName(largest), n: largest })
      : fill(rules.several, {
          sizes: listed(sizes.map((size) => fill(rules.size, { n: size, size: `${size} × ${size}` }))),
        });
  return {
    heading: page.heading,
    paragraphs: page.paragraphs.map((text) => fill(text, { rule })),
    caption: fill(caption, { answer: SUDOKU_BOX_EXAMPLES[largest].answer }),
  };
}

const listed = (items: readonly string[]) => (items.length < 2 ? items[0]! : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

/** The copy of each type for a 9 × 9 book. */
export const HOW_TO_PLAY: Readonly<Record<PuzzleKind, HowToPlayCopy>> = {
  wordsearch: howToPlayCopy('wordsearch'),
  sudoku: howToPlayCopy('sudoku'),
  maze: howToPlayCopy('maze'),
  scramble: howToPlayCopy('scramble'),
  fillin: howToPlayCopy('fillin'),
  crossword: howToPlayCopy('crossword'),
};
/** False until the owner has edited the how-to-play copy. */
export const HOW_TO_PLAY_REVIEWED: boolean = howToPlay.reviewed;

const cells = (start: Cell, dRow: number, dCol: number, length: number): Cell[] =>
  Array.from({ length }, (_, i) => ({ row: start.row + i * dRow, col: start.col + i * dCol }));

/** A 6 × 6 grid with FOX down the diagonal and SUN across: shown solved, as on the solutions pages. */
export const WORD_SEARCH_EXAMPLE: WordSearchResult = {
  grid: ['FQLPAM', 'ROETWB', 'DNXKHI', 'YJCGVT', 'USUNEP', 'HAWRZL'].map((row) => [...row]),
  placements: [
    { word: 'FOX', display: 'FOX', start: { row: 0, col: 0 }, direction: 'SE', cells: cells({ row: 0, col: 0 }, 1, 1, 3) },
    { word: 'SUN', display: 'SUN', start: { row: 4, col: 1 }, direction: 'E', cells: cells({ row: 4, col: 1 }, 0, 1, 3) },
  ],
  warnings: [],
  seed: 0,
  settings: {
    words: ['FOX', 'SUN'],
    rows: 6,
    cols: 6,
    directions: ['E', 'SE'],
    allowOverlap: true,
    filler: 'frequency',
    maxAttempts: 1,
    blocklistVersion: 1,
    letterFrequencyVersion: 1,
  },
  outputVersion: 1,
};

/** The crossword example: CAT across and ART down, sharing the A. Shown filled in. */
export const CROSSWORD_EXAMPLE = {
  rows: ['CAT', '.R.', '.T.'],
  entries: [
    { word: 'CAT', display: 'Cat', row: 0, col: 0, direction: 'across' as const, number: 1 },
    { word: 'ART', display: 'Art', row: 0, col: 1, direction: 'down' as const, number: 2 },
  ],
  unplaced: [],
  seed: 0,
  outputVersion: 1,
};

/** The number fill-in example: 417 across and 163 down, sharing the 1. Shown filled in. */
export const FILLIN_EXAMPLE = { rows: ['417', '.6.', '.3.'], settings: { size: 3 } } as const;

/** The word scramble example: its letters, spaced as the puzzles print them, and the word. */
export const SCRAMBLE_EXAMPLE = { scrambled: 'X F O', word: 'FOX' } as const;

/** The 9 × 9 book's box: its 5 missing. */
export const SUDOKU_BOX_EXAMPLE = SUDOKU_BOX_EXAMPLES[9];

const WALL: Record<MazeSide, number> = { N: 1, E: 2, S: 4, W: 8 };

/**
 * A 4 × 4 maze, Start at the top left and Finish at the bottom right (as 'corners' mazes
 * are), from its passages: each pair of neighbouring cells with no wall between them.
 */
function exampleMaze(): MazeResult {
  const cols = 4;
  const rows = 4;
  const passages: [number, number][] = [
    [0, 4], [4, 5], [5, 1], [1, 2], [2, 3], [2, 6], [6, 7], [6, 10],
    [10, 9], [9, 8], [8, 12], [12, 13], [10, 11], [11, 15], [15, 14],
  ];
  const walls = Array<number>(cols * rows).fill(WALL.N | WALL.E | WALL.S | WALL.W);
  const open = (cell: number, side: MazeSide) => (walls[cell]! &= ~WALL[side]);
  for (const [a, b] of passages) {
    const across = b - a === 1 || a - b === 1;
    const [first, second] = a < b ? [a, b] : [b, a];
    open(first, across ? 'E' : 'S');
    open(second, across ? 'W' : 'N');
  }
  open(0, 'N');
  open(15, 'S');
  return {
    cols,
    rows,
    cells: walls,
    start: 0,
    end: 15,
    openings: [
      { cell: 0, side: 'N' },
      { cell: 15, side: 'S' },
    ],
    solutionPath: [0, 4, 5, 1, 2, 6, 10, 11, 15],
    // Counted by hand; not rated (score 0).
    metrics: { solutionLength: 9, deadEnds: 4, turns: 6, junctions: 3, score: 0 },
    seed: 0,
    settings: { cols, rows, algorithm: 'backtracker', endpoints: 'corners' },
    outputVersion: 1,
  };
}

export const MAZE_EXAMPLE: MazeResult = exampleMaze();
