// Sudoku engine: public API.
export {
  DEFAULT_SUDOKU_ATTEMPTS,
  EASY_CLUE_RANGE,
  generateSudoku,
  MIN_CLUES,
  SUDOKU_OUTPUT_VERSION,
} from './generate';
export { geometry, SUDOKU_9X9 } from './geometry';
export type { Geometry, SudokuSize } from './geometry';
export { sudokuFromString, sudokuToString } from './grid';
export { DIFFICULTIES as SUDOKU_DIFFICULTIES, ratePuzzle } from './rate';
export { countSolutions, solveSudoku } from './solver';
export {
  FOUR_BY_FOUR_GRID_COUNT,
  SMALL_DIFFICULTIES as SMALL_SUDOKU_DIFFICULTIES,
  SMALL_SUDOKU_LEVELS,
  SUDOKU_BOXES,
  SUDOKU_GRID_SIZES,
  SUDOKU_TECHNIQUES,
  sudokuDifficultiesFor,
} from './bands';
export { deckGrid } from './deck';
export type { TechniqueBand } from './bands';
export type {
  SmallSudokuSize,
  SudokuDeck,
  SudokuDifficulty,
  SudokuGridSize,
  SudokuOptions,
  SudokuRating,
  SudokuResult,
  SudokuSettings,
  SudokuSymmetry,
  Technique,
} from './types';
export { verifySudoku } from './verify';
export type { SudokuVerification } from './verify';
