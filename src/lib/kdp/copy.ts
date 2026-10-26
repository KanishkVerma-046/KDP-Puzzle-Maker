import { BARCODE, COVER, PAPERBACK_TRIMS, VERIFIED_ON } from './data';
import { getInkPaper } from './trims';

/**
 * KDP numbers as display strings for guide copy, so no guide types one by hand. MDX
 * imports `KDP_VALUES` (`{KDP_VALUES.spineTextMinPages}`); frontmatter text such as FAQ
 * answers uses `{spineTextMinPages}` tokens, filled by `fillKdpValues`.
 */
const limits = PAPERBACK_TRIMS.trims.flatMap((trim) => Object.values(trim.pageLimits)).filter((l) => l !== null);
const factor = (id: Parameters<typeof getInkPaper>[0]) => String(getInkPaper(id).spinePerPage);

export const KDP_VALUES = {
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
  minPages: String(Math.min(...limits.map((l) => l.min))),
  maxPages: String(Math.max(...limits.map((l) => l.max))),
  verifiedOn: new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(VERIFIED_ON)),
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
