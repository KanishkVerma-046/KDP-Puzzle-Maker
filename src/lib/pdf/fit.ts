// The PDF writer's layout half, for the UI: fit checks, page geometry, answer marks and
// styles, with no pdf-lib or fontkit (a test walks the imports). Islands import this
// (`@lib/pdf/fit`); only the PDF worker imports `@lib/pdf`.
export { fontMetrics, PDF_CHARSET, PDF_FONTS } from './fonts';
export type { BuiltInFontId, FontMetrics, PdfFontId, SellerFontId } from './fonts';
export { ANSWER_SHADE, JUMBO_PRINT, LARGE_PRINT_COMPACT_ANSWER_MIN_FONT_PT, LARGE_PRINT_MIN_FONT_PT, SHADES } from './guards';
export { centredBaseline, layoutHeading, PdfFitError, puzzleHeading } from './layout';
export type { DoesntFit, HeadingLayout, HeadingStyle, PuzzleMode } from './layout';
export type { Box, PathCommand, Point } from './page';
export type { LargePrintAnswers, Shade } from './guards';
export { layoutPageNumber, PAGE_NUMBER_STYLES, pageBody, pageNumberBand } from './page-number';
export type { PageNumberLayout, PageNumberPosition } from './page-number';
export { pageSizePt } from './page-size';
export {
  creditDefault,
  creditText,
  HOME_MARGIN_IN,
  HOME_PAGE_SIZES,
  isHomeSize,
  printableFonts,
  printableLayout,
} from './printable-layout';
export type { PrintableKind, PrintableLayout, PrintablePageSize } from './printable-layout';
export { fitTextInBox, measureText, wrapText } from './text';
export {
  answerMarks,
  cellCentre,
  fitWordSearch,
  DEFAULT_ANSWER_STYLE,
  WORD_SEARCH_ANSWER_STYLES,
  WORD_SEARCH_STYLES,
  wordSearchSpec,
  clueEntries,
  shapeFrame,
} from './wordsearch';
export type { ClueEntry, ClueList } from './clue-block';
export type { AnswerMark, GridLimit, WordSearchAnswerStyle, WordSearchFit, WordSearchLayout, WordSearchSpec } from './wordsearch';
export { fitSudoku, SUDOKU_STYLES } from './sudoku';
export { fitAnswerThumbnail, thumbnailBoxes } from './thumbnail';
export type { ThumbnailSpecs } from './thumbnail';
export { BLANK_SUDOKU, blankSudoku, gridSizeOf, SMALL_CELL_SCALE } from './sudoku';
export type { SudokuFit, SudokuGrids, SudokuLayout } from './sudoku';
export { isSheetCount, PRINTABLE_SHEET_COUNTS, SHEET_COUNTS, sheetGrid, sheetPuzzleLabel } from './sheet';
export type { PrintableSheetCount, SheetCount } from './sheet';
export { BLANK_SUDOKU_SHEET_COUNTS, fitBlankSudokuSheet, fitSudokuSheet, isSudokuSheetCount, SUDOKU_SHEET_COUNTS, sudokuPackSheets } from './sudoku-sheet';
export type { SudokuPackSheet, SudokuSheetCount, SudokuSheetFit, SudokuSheetLabels, SudokuSheetLayout, SudokuSheetOptions } from './sudoku-sheet';
export { fitMaze, MAZE_STYLES, mazeDrawing, mazeSpec } from './maze';
export { svgPathData } from './svg-writer';
export type { SudokuStyle } from './sudoku';
export type { WordSearchStyle } from './wordsearch';
export type { MazeDrawing, MazeFit, MazeLayout, MazeMarker, MazeMarkers, MazeSpec, MazeStyle } from './maze';
export { fitMazeSheet } from './maze-sheet';
export { drawScrambleSheet, fitScramblePage, SCRAMBLE_STYLES, scrambleAnswer, scramblePool, scrambleSheets } from './scramble';
export type { ScrambleHint, ScramblePoolWord, ScrambleSet } from './scramble';
export { DisplayList } from './display-list';
export { svgPage, type SvgPage } from './svg-writer';
export type { MazeSheetFit, MazeSheetLayout, MazeSheetOptions } from './maze-sheet';
export { drawFillinSheet, FILLIN_INSTRUCTION, FILLIN_STYLES, fillinGroups, fillinGroupTitle, fitFillinPage, fitFillinThumbnail, renderFillinGrid, renderFillinPage } from './fillin';
export type { FillinPageLayout, FillinSet } from './fillin';
export { drawNonogramSheet, fitNonogramPage, NONOGRAM_INSTRUCTION, NONOGRAM_STYLES, nonogramLabel, renderNonogramGrid } from './nonogram';
export type { NonogramSet } from './nonogram';
export { CROSSWORD_STYLES, crosswordDrawer, crosswordSize, fitCrosswordSet, fitCrosswordSlot, fitCrosswordThumbnail, renderCrosswordGrid } from './crossword';
export type { CrosswordSet } from './crossword';
