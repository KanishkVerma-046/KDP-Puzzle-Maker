import type { CrosswordResult, FillinResult, MazeResult, ScrambleResult, SudokuGridSize, SudokuResult, WordSearchResult } from '@lib/puzzles';
import type { FillinSize } from '@lib/puzzles/fillin/limits';
import { drawCrosswordThumbnail, fitCrosswordThumbnail, type CrosswordThumbnailFit } from './crossword';
import { drawFillinThumbnail, fitFillinThumbnail, type FillinThumbnailFit } from './fillin';
import { drawMazeThumbnail, fitMazeThumbnail, type MazeFit, type MazeSpec } from './maze';
import { drawScrambleThumbnail, fitScrambleThumbnail, type ScrambleThumbnailFit, type ScrambleThumbnailSpec } from './scramble';
import type { Box, DrawSurface } from './surface';
import { drawSudokuThumbnail, fitSudokuThumbnail, type SudokuFit } from './sudoku';
import {
  drawWordSearchThumbnail,
  fitWordSearchThumbnail,
  type ThumbnailOptions,
  type WordSearchFit,
  type WordSearchSpec,
  type WordSearchThumbnailOptions,
} from './wordsearch';

/*
 * Compact answer keys for the solutions section (T15): the grid with its answer marks and
 * a label ("Puzzle 12"), no word bank, instructions or Start/Finish markers. Made to fit
 * 4–9 per page; anything too small for its minimum sizes is refused with a reason.
 */

/** The puzzle kinds (the same names as the worker's PUZZLE_KINDS) and their results. */
export interface PuzzleResults {
  wordsearch: WordSearchResult;
  sudoku: SudokuResult;
  maze: MazeResult;
  scramble: ScrambleResult;
  fillin: FillinResult;
  crossword: CrosswordResult;
}

export type PuzzleKind = keyof PuzzleResults;

/** What a thumbnail needs to be laid out before the puzzle exists (a sudoku: its grid side; null for 9 × 9). */
export interface ThumbnailSpecs {
  wordsearch: WordSearchSpec;
  sudoku: { size: SudokuGridSize } | null;
  maze: MazeSpec;
  scramble: ScrambleThumbnailSpec;
  fillin: { size: FillinSize };
  crossword: { cols: number; rows: number };
}

/** Options per kind: word search thumbnails also take an answer style. */
export interface ThumbnailOptionsByKind {
  wordsearch: WordSearchThumbnailOptions;
  sudoku: ThumbnailOptions;
  maze: ThumbnailOptions;
  scramble: ThumbnailOptions;
  fillin: ThumbnailOptions;
  crossword: ThumbnailOptions;
}

export interface ThumbnailFits {
  wordsearch: WordSearchFit;
  sudoku: SudokuFit;
  maze: MazeFit;
  scramble: ScrambleThumbnailFit;
  fillin: FillinThumbnailFit;
  crossword: CrosswordThumbnailFit;
}

export function fitAnswerThumbnail<K extends PuzzleKind>(kind: K, box: Box, spec: ThumbnailSpecs[K], options: ThumbnailOptionsByKind[K]): ThumbnailFits[K] {
  const fits: { [P in PuzzleKind]: (spec: ThumbnailSpecs[P]) => ThumbnailFits[P] } = {
    wordsearch: (s) => fitWordSearchThumbnail(box, s, options),
    sudoku: (s) => fitSudokuThumbnail(box, options, s?.size ?? 9),
    maze: (s) => fitMazeThumbnail(box, s, options),
    scramble: (s) => fitScrambleThumbnail(box, s, options),
    fillin: (s) => fitFillinThumbnail(box, s.size, options),
    crossword: (s) => fitCrosswordThumbnail(box, s, options),
  };
  return fits[kind](spec);
}

export function drawAnswerThumbnail<K extends PuzzleKind>(
  kind: K,
  page: DrawSurface,
  box: Box,
  result: PuzzleResults[K],
  options: ThumbnailOptionsByKind[K],
): ThumbnailFits[K] {
  const draws: { [P in PuzzleKind]: (result: PuzzleResults[P]) => ThumbnailFits[P] } = {
    wordsearch: (r) => drawWordSearchThumbnail(page, box, r, options),
    sudoku: (r) => drawSudokuThumbnail(page, box, r, options),
    maze: (r) => drawMazeThumbnail(page, box, r, options),
    scramble: (r) => drawScrambleThumbnail(page, box, r, options),
    fillin: (r) => drawFillinThumbnail(page, box, r, options),
    crossword: (r) => drawCrosswordThumbnail(page, box, r, options),
  };
  return draws[kind](result);
}

/** Space between thumbnails, and the height kept for each one's label line, in points. */
export const THUMBNAIL_GAP = { standard: 9, largePrint: 18 } as const;
const LABEL_ROOM = { standard: 18, largePrint: 32 } as const;

/**
 * Splits `box` into `count` equal cells in reading order, with gaps between them: as many
 * columns (up to 3) as give the largest square below each cell's label, so square grids
 * get the most room (on a portrait page: 6 in 2 columns × 3 rows, 9 in 3 × 3), or the
 * given number of `columns`. Sheets pass their own gap and label room for full-size puzzles.
 */
export function thumbnailBoxes(
  box: Box,
  count: number,
  { largePrint = false, gap: gapOption, labelRoom, columns: fixed }: { largePrint?: boolean; gap?: number; labelRoom?: number; columns?: number } = {},
): Box[] {
  const gap = gapOption ?? (largePrint ? THUMBNAIL_GAP.largePrint : THUMBNAIL_GAP.standard);
  const label = labelRoom ?? (largePrint ? LABEL_ROOM.largePrint : LABEL_ROOM.standard);
  let best = { columns: 1, rows: count, side: -Infinity };
  for (let columns = fixed ?? 1; columns <= (fixed ?? Math.min(3, count)); columns++) {
    const rows = Math.ceil(count / columns);
    const side = Math.min((box.width - (columns - 1) * gap) / columns, (box.height - (rows - 1) * gap) / rows - label);
    if (side > best.side) best = { columns, rows, side };
  }
  const { columns, rows } = best;
  const width = (box.width - (columns - 1) * gap) / columns;
  const height = (box.height - (rows - 1) * gap) / rows;
  return Array.from({ length: count }, (_, i) => ({
    x: box.x + (i % columns) * (width + gap),
    y: box.y + box.height - (Math.floor(i / columns) + 1) * height - Math.floor(i / columns) * gap,
    width,
    height,
  }));
}
