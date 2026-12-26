// KDP rules module: the single source of every KDP print rule and measurement.
export * from './data';
export { fillKdpValues, KDP_VALUES } from './copy';
export type { KdpValueName } from './copy';
export { barcodeBox, coverPixels, coverSize, spineTextAllowed, spineWidth } from './cover';
export type { CoverLayout, Rect, Span, SpineTextRule } from './cover';
export {
  contentBox,
  gutterBand,
  gutterFor,
  interiorPageSize,
  MARGIN_ALLOWANCES,
  marginsFor,
  nextGutterBand,
  outsideMarginFor,
} from './margins';
export type { ContentBox, MarginProfile, Margins, Size } from './margins';
export { getInkPaper, getTrim, inkPaperPhrase, normalizePageCount, pageLimitsFor, pageRangeFor } from './trims';
export {
  COVER_INCH_DECIMALS,
  formatCoverInches,
  formatCoverSize,
  formatDimensions,
  formatLength,
  formatPages,
  inToMm,
  inToPt,
  MM_PER_INCH,
  mmToIn,
  NBSP,
  nbspUnits,
  POINTS_PER_INCH,
  ptToIn,
  roundForDisplay,
  withArticle,
  withUnit,
} from './units';
export type { LengthUnit } from './units';
export { validateInterior } from './validate';
export type { InteriorIssue, InteriorIssueCode, InteriorSpec } from './validate';
export * from './royalty-data';
export {
  expandedDistribution,
  expandedMinListPrice,
  getMarketplace,
  minListPrice,
  parseMoney,
  printingCost,
  roundMoney,
  royalty,
  royaltyRate,
} from './royalty';
export type { ExpandedDistribution, PrintingCost } from './royalty';
