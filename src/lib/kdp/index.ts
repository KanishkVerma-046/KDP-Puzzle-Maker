// KDP rules module: the single source of every KDP print rule and measurement.
export * from './data';
export { coverSize, spineTextAllowed, spineWidth } from './cover';
export type { CoverLayout, Rect, Span, SpineTextRule } from './cover';
export {
  contentBox,
  gutterFor,
  interiorPageSize,
  MARGIN_ALLOWANCES,
  marginsFor,
  outsideMarginFor,
} from './margins';
export type { ContentBox, MarginProfile, Margins, Size } from './margins';
export { getInkPaper, getTrim, normalizePageCount, pageLimitsFor } from './trims';
export {
  formatLength,
  inToMm,
  inToPt,
  MM_PER_INCH,
  mmToIn,
  POINTS_PER_INCH,
  ptToIn,
  roundForDisplay,
} from './units';
export type { LengthUnit } from './units';
export { validateInterior } from './validate';
export type { InteriorIssue, InteriorIssueCode, InteriorSpec } from './validate';
