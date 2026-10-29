import type { Cell, MazeResult, MazeSide, WordSearchResult } from '@lib/puzzles';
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

export const HOW_TO_PLAY: Readonly<Record<PuzzleKind, HowToPlayCopy>> = howToPlay.pages;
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

/** One sudoku box with its 5 missing (row-major, 0 = empty), and that answer. */
export const SUDOKU_BOX_EXAMPLE = { digits: [2, 7, 4, 9, 0, 1, 6, 3, 8], answer: 5 } as const;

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
