// PDF writer: pure TypeScript over pdf-lib, no DOM, so it runs in the worker. Font bytes
// are passed in; nothing here fetches. API and decisions: docs/engines.md ("PDF writer").
export { addPage, addPageOfSize, createDocument, pageSizePt } from './document';
export type { DocumentOptions, PageSize, PdfDocument } from './document';
export { fontMetrics, PDF_CHARSET, PDF_FONT_FEATURES, PDF_FONTS } from './fonts';
export type { BuiltInFontId, FontBytes, FontMetrics, PdfFont, PdfFontId, SellerFontId } from './fonts';
export {
  ANSWER_SHADE,
  assertFontSize,
  assertLineWidth,
  assertShade,
  isAllowedShade,
  JUMBO_PRINT,
  LARGE_PRINT_COMPACT_ANSWER_MIN_FONT_PT,
  LARGE_PRINT_MIN_FONT_PT,
  PdfGuardError,
  SHADES,
} from './guards';
export type { LargePrintAnswers, Shade } from './guards';
export { PdfPage } from './page';
export type {
  Box,
  DrawnElement,
  ElementRole,
  LineCap,
  PathCommand,
  PathOptions,
  PathStyle,
  Point,
  Stroke,
  TextOptions,
} from './page';
export { fitTextInBox, measureText, wrapText } from './text';
export type { TextResult } from './text';
export { capsulePath } from './shapes';
export { centredBaseline, doesntFit, layoutHeading, PdfFitError, puzzleHeading } from './layout';
export type { DoesntFit, HeadingLayout, HeadingStyle, PuzzleMode } from './layout';
export {
  answerMarks,
  cellCentre,
  drawWordSearch,
  drawWordSearchThumbnail,
  fitWordSearch,
  fitWordSearchThumbnail,
  renderWordSearch,
  DEFAULT_ANSWER_STYLE,
  WORD_SEARCH_ANSWER_STYLES,
  WORD_SEARCH_STYLES,
  wordSearchSpec,
} from './wordsearch';
export type {
  AnswerMark,
  GridLimit,
  ThumbnailOptions,
  WordSearchAnswerStyle,
  WordSearchThumbnailOptions,
  WordSearchDrawOptions,
  WordSearchFit,
  WordSearchLayout,
  WordSearchSpec,
  WordSearchStyle,
} from './wordsearch';
export { BLANK_SUDOKU, blankSudoku, drawSudoku, drawSudokuThumbnail, fitSudoku, fitSudokuThumbnail, gridSizeOf, renderSudoku, SMALL_CELL_SCALE, SUDOKU_STYLES } from './sudoku';
export type { SudokuDrawOptions, SudokuFit, SudokuGrids, SudokuLayout, SudokuStyle } from './sudoku';
export { isSheetCount, PRINTABLE_SHEET_COUNTS, SHEET_COUNTS, SHEET_GAP, sheetCells, sheetPuzzleLabel } from './sheet';
export type { PrintableSheetCount, SheetCells, SheetCellsOptions, SheetCount } from './sheet';
export {
  BLANK_SUDOKU_SHEET_COUNTS,
  drawBlankSudokuSheet,
  drawSudokuSheet,
  fitBlankSudokuSheet,
  fitSudokuSheet,
  isSudokuSheetCount,
  SUDOKU_SHEET_COUNTS,
  sudokuPackSheets,
} from './sudoku-sheet';
export type {
  BlankSudokuSheetOptions,
  SudokuPackSheet,
  SudokuSheetCount,
  SudokuSheetFit,
  SudokuSheetLabels,
  SudokuSheetLayout,
  SudokuSheetOptions,
} from './sudoku-sheet';
export { drawMaze, drawMazeThumbnail, fitMaze, fitMazeThumbnail, MAZE_STYLES, mazeDrawing, mazeSpec, renderMaze } from './maze';
export type { MazeDrawing, MazeDrawOptions, MazeFit, MazeLayout, MazeMarker, MazeSpec, MazeStyle } from './maze';
export { drawMazeSheet, fitMazeSheet } from './maze-sheet';
export { fitFillinPage, renderFillinGrid, renderFillinPage, FILLIN_STYLES } from './fillin';
export type { FillinPageLayout, FillinPageOptions, FillinStyle } from './fillin';
export { drawNonogramSheet, fitNonogramPage, NONOGRAM_STYLES, renderNonogramGrid } from './nonogram';
export type { NonogramPageLayout, NonogramSet } from './nonogram';
export { CROSSWORD_STYLES, crosswordDrawer, fitCrosswordSet, renderCrosswordGrid } from './crossword';
export type { CrosswordFit, CrosswordSet, CrosswordStyle } from './crossword';
export { fitScramblePage, renderScramblePage, SCRAMBLE_STYLES, scrambleHint, scramblePool } from './scramble';
export type { ScrambleHint, ScramblePageLayout, ScramblePageOptions, ScramblePoolWord } from './scramble';
export type { MazeSheetFit, MazeSheetLayout, MazeSheetOptions } from './maze-sheet';
export { drawAnswerThumbnail, fitAnswerThumbnail, THUMBNAIL_GAP, thumbnailBoxes } from './thumbnail';
export type { PuzzleKind, PuzzleResults, ThumbnailFits, ThumbnailOptionsByKind, ThumbnailSpecs } from './thumbnail';
export {
  creditDefault,
  creditText,
  exportPrintable,
  HOME_MARGIN_IN,
  HOME_PAGE_SIZES,
  isHomeSize,
  printableFonts,
  printableLayout,
  renderPrintable,
} from './printable';
export type { PrintableInput, PrintableKind, PrintableLayout, PrintableOptions, PrintablePageSize } from './printable';
export { ANSWER_KEY_HEADING, answerKeyLabel, answerKeyPages, exportPrintablePack, printablePackFonts, renderPrintablePack } from './printable-pack';
export type {
  BlankSudokuPackOptions,
  MazePackOptions,
  MazePackPuzzle,
  PackFontOptions,
  PackPage,
  PrintablePackAnswers,
  PrintablePackOptions,
  PrintablePackPuzzle,
  SudokuPackOptions,
  SudokuPackPuzzle,
  WordSearchPackOptions,
} from './printable-pack';
