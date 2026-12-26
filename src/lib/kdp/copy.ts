import { BARCODE, BLANK_PAGES, COVER, EDGE_MARGINS, GUTTER_BANDS, INTERIOR, LARGE_TRIM, OWN_BARCODE, PAPERBACK_TRIMS, COVER_VERIFIED_ON, VERIFIED_ON } from './data';
import { MARGIN_ALLOWANCES } from './margins';
import { EXPANDED_DISTRIBUTION, MARKETPLACES, PRINTING_COSTS, ROYALTY_RATES, ROYALTY_VERIFIED_ON } from './royalty-data';
import { getInkPaper } from './trims';

/**
 * KDP numbers as display strings for guide copy, so no guide types one by hand. MDX
 * imports `KDP_VALUES` (`{KDP_VALUES.spineTextMinPages}`); frontmatter text such as FAQ
 * answers uses `{spineTextMinPages}` tokens, filled by `fillKdpValues`.
 */
const limits = PAPERBACK_TRIMS.trims.flatMap((trim) => Object.values(trim.pageLimits)).filter((l) => l !== null);
const { bands } = GUTTER_BANDS;
const factor = (id: Parameters<typeof getInkPaper>[0]) => String(getInkPaper(id).spinePerPage);

const longDate = (iso: string) => new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(iso));

const [us] = MARKETPLACES;
const percent = (rate: number) => String(Math.round(rate * 100));
const blackUs = PRINTING_COSTS.tables['black-white'];

export const KDP_VALUES = {
  royaltyHighRate: percent(ROYALTY_RATES.high),
  royaltyLowRate: percent(ROYALTY_RATES.low),
  royaltyExpandedRate: percent(ROYALTY_RATES.expanded),
  /** Amazon.com's prices and black-ink costs, for examples. */
  usHighRateFrom: us!.highRateFrom.toFixed(2),
  usMaxListPrice: String(us!.maxListPrice),
  usBlackFlatCost: blackUs.flat!.us[0].toFixed(2),
  usBlackFlatLargeCost: blackUs.flat!.us[1].toFixed(2),
  usBlackFixed: blackUs.perPage.us![0].toFixed(2),
  usBlackPerPage: String(blackUs.perPage.us![1]),
  usBlackLargePerPage: String(blackUs.perPage.us![3]),
  blackPerPageFrom: String(blackUs.perPageFrom),
  blackPerPageFromAu: String(blackUs.perPageFromAu),
  marketplaceCount: String(MARKETPLACES.length),
  expandedMarketplaceCount: String(EXPANDED_DISTRIBUTION.marketplaces.length),
  /** When the royalty and printing cost pages and KDP's calculator were read. */
  royaltyVerifiedOn: longDate(ROYALTY_VERIFIED_ON),
  spinePerPageWhite: factor('black-white'),
  spinePerPageCream: factor('black-cream'),
  spinePerPageGroundwood: factor('black-groundwood'),
  spinePerPageStandardColor: factor('standard-color'),
  spinePerPagePremiumColor: factor('premium-color'),
  spineTextMinPages: String(COVER.spineTextMinPages),
  coverCreatorSpineTextMinPages: String(COVER.coverCreatorSpineTextMinPages),
  spineTextClearance: String(COVER.spineTextClearance),
  coverBleed: String(COVER.bleed),
  coverMinImageDpi: String(COVER.minImageDpi),
  coverTextSafeInset: String(COVER.textSafeInset),
  coverFoldVariance: String(COVER.foldVariance),
  coverMinFontSizePt: String(COVER.minFontSizePt),
  coverMaxFileMb: String(COVER.maxFileMb),
  coverRecommendedFileMb: String(COVER.recommendedFileMb),
  barcodeWidth: String(BARCODE.width),
  barcodeHeight: String(BARCODE.height),
  barcodeInset: String(OWN_BARCODE.minInset),
  maxBlankPagesInRow: String(BLANK_PAGES.maxInRow),
  maxBlankPagesAtEnd: String(BLANK_PAGES.maxAtEnd),
  interiorBleed: String(INTERIOR.bleed),
  interiorMinFontSizePt: String(INTERIOR.minFontSizePt),
  interiorMinLineWidthPt: String(INTERIOR.minLineWidthPt),
  edgeMarginNoBleed: String(EDGE_MARGINS.noBleed),
  edgeMarginBleed: String(EDGE_MARGINS.bleed),
  gutterMin: String(bands[0].gutter),
  gutterMinMaxPages: String(bands[0].maxPages),
  gutterMax: String(bands.at(-1)!.gutter),
  gutterMaxMinPages: String(bands.at(-1)!.minPages),
  recommendedEdgeAllowance: String(MARGIN_ALLOWANCES.edge),
  recommendedGutterAllowance: String(MARGIN_ALLOWANCES.gutter),
  recommendedEdgeNoBleed: String(EDGE_MARGINS.noBleed + MARGIN_ALLOWANCES.edge),
  recommendedEdgeBleed: String(EDGE_MARGINS.bleed + MARGIN_ALLOWANCES.edge),
  largeTrimMaxWidth: String(LARGE_TRIM.maxRegularWidth),
  largeTrimMaxHeight: String(LARGE_TRIM.maxRegularHeight),
  trimCount: String(PAPERBACK_TRIMS.trims.length),
  minPages: String(Math.min(...limits.map((l) => l.min))),
  maxPages: String(Math.max(...limits.map((l) => l.max))),
  /** Standard colour ink's own minimum, higher than the others'. */
  standardColorMinPages: String(Math.min(...PAPERBACK_TRIMS.trims.flatMap((t) => t.pageLimits['standard-color'] ?? []).map((l) => l.min))),
  verifiedOn: longDate(VERIFIED_ON),
  /** When the cover rules were last checked (cover and spine pages). */
  coverVerifiedOn: longDate(COVER_VERIFIED_ON),
  /** When the barcodes page was checked. */
  barcodeVerifiedOn: longDate(OWN_BARCODE.verifiedOn),
  /** When the blank-page limits were checked. */
  blankPagesVerifiedOn: longDate(BLANK_PAGES.verifiedOn),
} as const;

export type KdpValueName = keyof typeof KDP_VALUES;

/** Replaces `{name}` tokens with KDP values. Throws on an unknown name, so a typo fails the build. */
export function fillKdpValues(text: string): string {
  return text.replace(/\{(\w+)\}/g, (_, name: string) => {
    if (!(name in KDP_VALUES)) {
      throw new Error(`Unknown KDP value "${name}". Known values: ${Object.keys(KDP_VALUES).join(', ')}.`);
    }
    return KDP_VALUES[name as KdpValueName];
  });
}
