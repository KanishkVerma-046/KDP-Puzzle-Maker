import { describe, expect, it } from 'vitest';
import {
  BARCODE,
  BLANK_PAGES,
  COVER,
  EDGE_MARGINS,
  GUTTER_BANDS,
  INK_PAPERS,
  INTERIOR,
  LARGE_TRIM,
  OWN_BARCODE,
  PAPERBACK_TRIMS,
  COVER_VERIFIED_ON,
  VERIFIED_ON,
} from './data';

/** Re-checked for the cover template (T23). */
const COVER_TABLES = new Set<unknown>([BARCODE, COVER, INK_PAPERS]);
const TABLES = { BARCODE, BLANK_PAGES, COVER, EDGE_MARGINS, GUTTER_BANDS, INK_PAPERS, INTERIOR, LARGE_TRIM, OWN_BARCODE, PAPERBACK_TRIMS };

describe('KDP data tables', () => {
  it.each(Object.entries(TABLES))('%s names a KDP help page and a check date', (_, table) => {
    expect(table.sourceUrl).toMatch(/^https:\/\/kdp\.amazon\.com\/.*help\/topic\/\w+$/);
    // The barcodes page was read later than the others (the audit, F-011).
    // The blank-page limits are on the formatting-issues page (F-010).
    const later = table === OWN_BARCODE ? '2026-12-25' : table === BLANK_PAGES ? '2026-12-23' : undefined;
    expect(table.verifiedOn).toBe(later ?? (COVER_TABLES.has(table) ? COVER_VERIFIED_ON : VERIFIED_ON));
    expect(typeof table.verified).toBe('boolean');
  });

  it('allows 4 blank pages in a row at the start or middle and 10 at the end', () => {
    expect([BLANK_PAGES.maxInRow, BLANK_PAGES.maxAtEnd]).toEqual([4, 10]);
  });

  it('has 16 US paperback trims with unique ids', () => {
    const ids = PAPERBACK_TRIMS.trims.map((t) => t.id);
    expect(ids).toHaveLength(16);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(expect.arrayContaining(['5x8', '6x9', '8x10', '8.5x11']));
  });

  it('flags large trims exactly as KDP defines them (> 6.12" wide or > 9" tall)', () => {
    for (const t of PAPERBACK_TRIMS.trims) {
      const large = t.width > LARGE_TRIM.maxRegularWidth || t.height > LARGE_TRIM.maxRegularHeight;
      expect(t.large, t.id).toBe(large);
    }
  });

  it('gives every trim page limits for each ink/paper it allows, with min < max', () => {
    const inkPaperIds = INK_PAPERS.types.map((p) => p.id);
    for (const t of PAPERBACK_TRIMS.trims) {
      expect(Object.keys(t.pageLimits).sort(), t.id).toEqual([...inkPaperIds].sort());
      const allowed = Object.values(t.pageLimits).filter((l) => l !== null);
      expect(allowed.length, t.id).toBeGreaterThan(0);
      for (const limits of allowed) {
        expect(limits.min, t.id).toBeGreaterThanOrEqual(24);
        expect(limits.min, t.id).toBeLessThan(limits.max);
        expect(limits.min % 2, t.id).toBe(0);
        expect(limits.max % 2, t.id).toBe(0);
        expect(limits.max, t.id).toBeLessThanOrEqual(GUTTER_BANDS.bands.at(-1)!.maxPages);
      }
    }
  });

  it('records the one unavailable combination: standard colour on 8.27 × 11.69', () => {
    const unavailable = PAPERBACK_TRIMS.trims.flatMap((t) =>
      Object.entries(t.pageLimits)
        .filter(([, l]) => l === null)
        .map(([id]) => `${t.id}:${id}`),
    );
    expect(unavailable).toEqual(['8.27x11.69:standard-color']);
  });

  it('has contiguous gutter bands from 24 pages, with growing gutters', () => {
    const { bands } = GUTTER_BANDS;
    expect(bands[0].minPages).toBe(24);
    for (let i = 1; i < bands.length; i++) {
      expect(bands[i].minPages).toBe(bands[i - 1].maxPages + 1);
      expect(bands[i].gutter).toBeGreaterThan(bands[i - 1].gutter);
    }
  });

  it('keeps the cover file size limits: 650 MB maximum, 40 MB recommended', () => {
    expect(COVER.maxFileMb).toBe(650);
    expect(COVER.recommendedFileMb).toBe(40);
  });

  it('sizes the barcode box KDP adds as 2" × 1.2" in the lower right of the back cover', () => {
    expect(BARCODE).toMatchObject({ width: 2, height: 1.2, panel: 'back', corner: 'bottom-right', verified: true });
  });
});
