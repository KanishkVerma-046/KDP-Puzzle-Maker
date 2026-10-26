// PDF writer: pure TypeScript over pdf-lib, no DOM, so it runs in the worker. Font bytes
// are passed in; nothing here fetches. API and decisions: docs/engines.md ("PDF writer").
export { addPage, createDocument, pageSizePt } from './document';
export type { DocumentOptions, PageSize, PdfDocument } from './document';
export { PDF_CHARSET, PDF_FONTS } from './fonts';
export type { FontBytes, PdfFont, PdfFontId } from './fonts';
export { assertFontSize, assertLineWidth, assertShade, isAllowedShade, PdfGuardError, SHADES } from './guards';
export type { Shade } from './guards';
export { PdfPage } from './page';
export type { Box, DrawnElement, PathCommand, PathStyle, Point, Stroke, TextOptions } from './page';
export { fitTextInBox, measureText, wrapText } from './text';
export type { TextResult } from './text';
export { capsulePath } from './shapes';
export { drawWordSearch, layoutWordSearch, WORD_SEARCH_STYLES, wordSearchHeading } from './wordsearch';
export type { WordSearchDrawOptions, WordSearchFit, WordSearchLayout, WordSearchStyle } from './wordsearch';
