import { describe, expect, it } from 'vitest';
import { fillKdpValues, KDP_VALUES } from './copy';
import { BARCODE, COVER, INK_PAPERS, PAPERBACK_TRIMS, COVER_VERIFIED_ON, VERIFIED_ON } from './data';
import { getInkPaper } from './trims';

describe('KDP_VALUES', () => {
  it('formats the spine factors from the ink and paper table', () => {
    expect(KDP_VALUES.spinePerPageWhite).toBe(String(getInkPaper('black-white').spinePerPage));
    expect(KDP_VALUES.spinePerPageCream).toBe(String(getInkPaper('black-cream').spinePerPage));
    expect(KDP_VALUES.spinePerPageGroundwood).toBe(String(getInkPaper('black-groundwood').spinePerPage));
    expect(KDP_VALUES.spinePerPagePremiumColor).toBe(String(getInkPaper('premium-color').spinePerPage));
  });

  it('takes the spine text rules from COVER', () => {
    expect(KDP_VALUES.spineTextMinPages).toBe(String(COVER.spineTextMinPages));
    expect(KDP_VALUES.coverCreatorSpineTextMinPages).toBe(String(COVER.coverCreatorSpineTextMinPages));
    expect(KDP_VALUES.spineTextClearance).toBe(String(COVER.spineTextClearance));
  });

  it('takes the cover zones, barcode and file limits from COVER and BARCODE', () => {
    expect(KDP_VALUES.coverTextSafeInset).toBe(String(COVER.textSafeInset));
    expect(KDP_VALUES.coverFoldVariance).toBe(String(COVER.foldVariance));
    expect(KDP_VALUES.coverMinFontSizePt).toBe(String(COVER.minFontSizePt));
    expect(KDP_VALUES.coverMaxFileMb).toBe(String(COVER.maxFileMb));
    expect(KDP_VALUES.coverRecommendedFileMb).toBe(String(COVER.recommendedFileMb));
    expect(KDP_VALUES.barcodeWidth).toBe(String(BARCODE.width));
    expect(KDP_VALUES.barcodeHeight).toBe(String(BARCODE.height));
  });

  it('gives the lowest minimum and the highest maximum page count over all trims', () => {
    const limits = PAPERBACK_TRIMS.trims.flatMap((trim) => Object.values(trim.pageLimits)).filter((l) => l !== null);
    expect(KDP_VALUES.minPages).toBe(String(Math.min(...limits.map((l) => l.min))));
    expect(KDP_VALUES.maxPages).toBe(String(Math.max(...limits.map((l) => l.max))));
    const color = PAPERBACK_TRIMS.trims.flatMap((trim) => trim.pageLimits['standard-color'] ?? []);
    expect(KDP_VALUES.standardColorMinPages).toBe(String(Math.min(...color.map((l) => l.min))));
    expect(Number(KDP_VALUES.standardColorMinPages)).toBeGreaterThan(Number(KDP_VALUES.minPages));
  });

  it('writes the verification date out in words', () => {
    expect(VERIFIED_ON).toBe('2026-10-26');
    expect(KDP_VALUES.verifiedOn).toBe('October 26, 2026');
    expect(COVER_VERIFIED_ON).toBe('2026-11-10');
    expect(KDP_VALUES.coverVerifiedOn).toBe('November 10, 2026');
    expect(KDP_VALUES.barcodeVerifiedOn).toBe('December 25, 2026');
  });

  it('has a spine factor for every ink and paper type', () => {
    for (const type of INK_PAPERS.types) {
      expect(Object.values(KDP_VALUES)).toContain(String(type.spinePerPage));
    }
    expect(KDP_VALUES.spinePerPageStandardColor).toBe(String(getInkPaper('standard-color').spinePerPage));
  });
});

describe('fillKdpValues', () => {
  it('replaces {name} tokens with KDP values', () => {
    expect(fillKdpValues('Spine text from {spineTextMinPages} pages.')).toBe(
      `Spine text from ${COVER.spineTextMinPages} pages.`,
    );
  });

  it('leaves text without tokens alone', () => {
    expect(fillKdpValues('No numbers here.')).toBe('No numbers here.');
  });

  it('throws on an unknown token, so a typo fails the build', () => {
    expect(() => fillKdpValues('{spineTextMinPage}')).toThrow(/Unknown KDP value "spineTextMinPage"/);
  });
});

describe('KDP_VALUES for the trim sizes and margins guide', () => {
  it('takes the margins, bleed and trim rules from the data tables', () => {
    expect(KDP_VALUES).toMatchObject({
      interiorBleed: '0.125',
      interiorMinFontSizePt: '7',
      interiorMinLineWidthPt: '0.75',
      edgeMarginNoBleed: '0.25',
      edgeMarginBleed: '0.375',
      gutterMin: '0.375',
      gutterMinMaxPages: '150',
      gutterMax: '0.875',
      gutterMaxMinPages: '701',
      recommendedEdgeAllowance: '0.25',
      recommendedGutterAllowance: '0.125',
      recommendedEdgeNoBleed: '0.5',
      recommendedEdgeBleed: '0.625',
      largeTrimMaxWidth: '6.12',
      largeTrimMaxHeight: '9',
      trimCount: String(PAPERBACK_TRIMS.trims.length),
    });
  });
});
