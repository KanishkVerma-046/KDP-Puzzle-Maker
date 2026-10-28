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
export { SUDOKU_TECHNIQUES } from './bands';
export type { TechniqueBand } from './bands';
export type {
  SudokuDifficulty,
  SudokuOptions,
  SudokuRating,
  SudokuResult,
  SudokuSettings,
  SudokuSymmetry,
  Technique,
} from './types';
export { verifySudoku } from './verify';
export type { SudokuVerification } from './verify';
