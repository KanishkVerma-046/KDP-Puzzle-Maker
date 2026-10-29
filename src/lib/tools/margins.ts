import {
  contentBox,
  formatPages,
  getTrim,
  gutterBand,
  interiorPageSize,
  marginsFor,
  nextGutterBand,
  PAPERBACK_TRIMS,
  pageRangeFor,
  ptToIn,
  withUnit,
  type GutterBand,
  type MarginProfile,
  type Margins,
  type PageLimits,
  type Size,
  type TrimSize,
} from '@lib/kdp';
import { formatWidth, type Units } from './book';
import { formatSize } from './cover';

/*
 * Margin and gutter calculator: settings, URL state, results, summary and the
 * build-time table as pure functions. The calculator is embedded in a guide, so its
 * URL parameters carry a prefix and leave the page's other parameters alone. The island
 * (src/components/tools/margins) only wires these to signals and the DOM.
 */

/** What the calculator form holds. `pages` is the raw text of the field. */
export interface MarginSettings {
  trim: string;
  pages: string;
  bleed: boolean;
  profile: MarginProfile;
  units: Units;
}

export const MARGIN_DEFAULTS: MarginSettings = {
  trim: '6x9',
  pages: '120',
  bleed: false,
  profile: 'recommended',
  units: 'in',
};

/** URL parameter names. Bleed, profile and units are only written when not the default. */
export const MARGIN_PARAMS = {
  trim: 'margin-trim',
  pages: 'margin-pages',
  bleed: 'margin-bleed',
  profile: 'margin-profile',
  units: 'margin-units',
} as const;

export const PROFILES: readonly MarginProfile[] = ['minimum', 'recommended'];
export const PROFILE_LABELS: Record<MarginProfile, string> = { minimum: 'KDP minimum', recommended: 'Recommended' };

const TRIM_IDS = new Set(PAPERBACK_TRIMS.trims.map((t) => t.id));
const WHOLE = /^\d+$/;
/** Longest page count kept from a URL; anything longer is not a book. */
const MAX_URL_DIGITS = 4;

/** Reads the prefixed settings from a query string. Unknown or invalid values quietly fall back to the defaults. */
export function parseMarginSearch(search: string): MarginSettings {
  const params = new URLSearchParams(search);
  const trim = params.get(MARGIN_PARAMS.trim) ?? '';
  const pages = params.get(MARGIN_PARAMS.pages) ?? '';
  const profile = params.get(MARGIN_PARAMS.profile);
  const units = params.get(MARGIN_PARAMS.units);
  return {
    trim: TRIM_IDS.has(trim) ? trim : MARGIN_DEFAULTS.trim,
    pages: WHOLE.test(pages) && pages.length <= MAX_URL_DIGITS ? String(Number(pages)) : MARGIN_DEFAULTS.pages,
    bleed: params.get(MARGIN_PARAMS.bleed) === 'on',
    profile: profile === 'minimum' || profile === 'recommended' ? profile : MARGIN_DEFAULTS.profile,
    units: units === 'mm' || units === 'in' ? units : MARGIN_DEFAULTS.units,
  };
}

/**
 * The query string with the settings written into `current`: other parameters keep their
 * place and value. `?margin-trim=6x9&margin-pages=120`, plus `margin-bleed=on`,
 * `margin-profile=minimum` and `margin-units=mm` when chosen. Empty when nothing is left.
 */
export function marginSearch(settings: MarginSettings, current = ''): string {
  const params = new URLSearchParams(current);
  for (const name of Object.values(MARGIN_PARAMS)) params.delete(name);
  const pages = settings.pages.trim();
  params.set(MARGIN_PARAMS.trim, settings.trim);
  if (WHOLE.test(pages)) params.set(MARGIN_PARAMS.pages, String(Number(pages)));
  if (settings.bleed) params.set(MARGIN_PARAMS.bleed, 'on');
  if (settings.profile !== MARGIN_DEFAULTS.profile) params.set(MARGIN_PARAMS.profile, settings.profile);
  if (settings.units !== MARGIN_DEFAULTS.units) params.set(MARGIN_PARAMS.units, settings.units);
  const query = params.toString();
  return query ? `?${query}` : '';
}

/** A page's live area (the printable rectangle inside the margins), in inches from the bottom-left of the PDF page. */
export interface LiveArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MarginResult {
  /** The page count as entered. */
  pages: number;
  /** Rounded up to even, as KDP prints it. */
  printedPages: number;
  addedBlankPages: number;
  trim: TrimSize;
  bleed: boolean;
  profile: MarginProfile;
  /** The page counts KDP prints at this trim, over every ink and paper. */
  range: PageLimits;
  /** The PDF page: the trim, plus bleed on the top, bottom and outside edge. */
  pageSize: Size;
  /** Both profiles, so the result can compare them. */
  margins: Record<MarginProfile, Margins>;
  /** contentBox() for the chosen profile, converted to inches. Odd pages are right-hand pages. */
  live: { right: LiveArea; left: LiveArea };
  band: GutterBand;
  /** Where the gutter next grows, if this trim prints that many pages. */
  next: GutterBand | null;
}

export type MarginOutcome = { ok: true; result: MarginResult } | { ok: false; field: 'pages'; message: string };

/** Hint for the page count field, naming the limits it is checked against. */
export function pagesHint(trim: TrimSize): string {
  const { min, max } = pageRangeFor(trim);
  return `KDP prints ${min} to ${formatPages(max)} at this trim size, depending on the paper.`;
}

export function calculateMargins(settings: MarginSettings): MarginOutcome {
  const raw = settings.pages.trim();
  if (raw === '') return { ok: false, field: 'pages', message: 'Enter the number of pages in your book.' };
  if (!WHOLE.test(raw)) return { ok: false, field: 'pages', message: 'Enter a whole number of pages, such as 120.' };

  const trim = getTrim(settings.trim);
  const range = pageRangeFor(trim);
  const pages = Number(raw);
  const printedPages = pages % 2 === 0 ? pages : pages + 1;
  const enter = `Enter ${range.min} to ${range.max}.`;
  if (pages < range.min) {
    return { ok: false, field: 'pages', message: `KDP needs at least ${formatPages(range.min)} for a paperback. ${enter}` };
  }
  if (printedPages > range.max) {
    return {
      ok: false,
      field: 'pages',
      message: `KDP prints at most ${formatPages(range.max)} at ${trim.label}, and fewer on some papers. ${enter}`,
    };
  }

  const { bleed, profile } = settings;
  const box = (pageNumber: number): LiveArea => {
    const b = contentBox({ trim, pageCount: printedPages, pageNumber, bleed, profile });
    return { x: ptToIn(b.x), y: ptToIn(b.y), width: ptToIn(b.width), height: ptToIn(b.height) };
  };
  const next = nextGutterBand(printedPages);
  return {
    ok: true,
    result: {
      pages,
      printedPages,
      addedBlankPages: printedPages - pages,
      trim,
      bleed,
      profile,
      range,
      pageSize: interiorPageSize(trim, { bleed }),
      margins: {
        minimum: marginsFor({ pageCount: printedPages, bleed, profile: 'minimum' }),
        recommended: marginsFor({ pageCount: printedPages, bleed, profile: 'recommended' }),
      },
      live: { right: box(1), left: box(2) },
      band: gutterBand(printedPages),
      next: next && next.minPages <= range.max ? next : null,
    },
  };
}

/** The chosen profile's gutter, from the result (KDP's minimum plus any allowance). */
export const chosenMargins = (result: MarginResult): Margins => result.margins[result.profile];

/** "0.5 in (recommended: 0.625 in)": KDP's minimum gutter at a page count, then the recommended one. */
function gutterPair(minimum: number, recommended: number, units: Units): string {
  return `${formatWidth(minimum, units)} (recommended: ${formatWidth(recommended, units)})`;
}

/** The current band's gutter: KDP's minimum, with the recommended value beside it. */
export function bandGutterText(result: MarginResult, units: Units): string {
  const { minimum, recommended } = result.margins;
  return `KDP’s minimum gutter is ${gutterPair(minimum.inside, recommended.inside, units)}.`;
}

/**
 * One sentence on the gutter band: where KDP's minimum next grows, or why it can't. Both
 * values are named, so a recommended gutter never reads as a KDP rule.
 */
export function nextStepText(result: MarginResult, units: Units): string {
  const { next, range, trim, bleed } = result;
  if (next) {
    const recommended = marginsFor({ pageCount: next.minPages, bleed, profile: 'recommended' }).inside;
    return `At ${formatPages(next.minPages)} KDP’s minimum gutter becomes ${gutterPair(next.gutter, recommended, units)}.`;
  }
  if (nextGutterBand(result.printedPages)) {
    // KDP has a wider band, but this trim can't reach it.
    return `${trim.label} prints at most ${formatPages(range.max)}, so KDP’s minimum gutter can’t grow further.`;
  }
  return 'This is KDP’s widest gutter band.';
}

/** "24–150 pages". */
export const bandText = (band: GutterBand): string => withUnit(`${band.minPages}–${band.maxPages}`, 'pages');

/** Plain-text summary for "Copy result". `pageUrl` is the page's absolute URL without a query. */
export function marginSummary(result: MarginResult, settings: MarginSettings, pageUrl: string, current = ''): string {
  const u = settings.units;
  const w = (inches: number) => formatWidth(inches, u);
  const chosen = chosenMargins(result);
  const minimum = result.margins.minimum;
  const pages =
    result.addedBlankPages > 0 ? `${formatPages(result.pages)} (printed as ${result.printedPages})` : formatPages(result.pages);
  const { right } = result.live;
  return [
    `${result.profile === 'minimum' ? 'KDP minimum margins' : 'Recommended margins (KDP’s minimum plus an allowance)'}: gutter (inside) ${w(chosen.inside)}; outside, top and bottom ${w(chosen.outside)}`,
    ...(result.profile === 'minimum' ? [] : [`KDP minimum: gutter ${w(minimum.inside)}; outside, top and bottom ${w(minimum.outside)}`]),
    `Live area: ${formatSize(right.width, right.height, u)} on every page. Odd (right-hand) pages have the gutter on the left, even (left-hand) pages on the right`,
    `Page size: ${formatSize(result.pageSize.width, result.pageSize.height, u)} ${result.bleed ? 'with bleed' : 'without bleed'}`,
    `Gutter band: ${bandText(result.band)}. ${bandGutterText(result, u)} ${nextStepText(result, u)}`,
    `Book: ${pages}, ${result.trim.label}`,
    `${pageUrl}${marginSearch(settings, current)}`,
  ].join('\n');
}

/** Short text for the polite live region. */
export function marginAnnouncement(outcome: MarginOutcome, units: Units): string {
  if (!outcome.ok) return outcome.message;
  const { result } = outcome;
  const m = chosenMargins(result);
  const { right } = result.live;
  return (
    `${PROFILE_LABELS[result.profile]} margins: gutter ${formatWidth(m.inside, units)}, ` +
    `outside, top and bottom ${formatWidth(m.outside, units)}. Live area ${formatSize(right.width, right.height, units)}.`
  );
}

/** The common puzzle book trims in the build-time live area table. */
export const LIVE_AREA_TRIMS = ['8.5x11', '8x10', '6x9', '5x8'];
/** One page count from each of the first three gutter bands (24–150, 151–300, 301–500). */
const LIVE_AREA_PAGE_COUNTS = [100, 200, 400];

export interface LiveAreaRow {
  trim: TrimSize;
  band: GutterBand;
  /** Live area width and height without bleed, in inches, for each profile. */
  minimum: Size;
  recommended: Size;
}

/** Rows for the build-time table: each common puzzle trim in the first three gutter bands, no bleed. */
export function liveAreaRows(): LiveAreaRow[] {
  return LIVE_AREA_TRIMS.flatMap((id) => {
    const trim = getTrim(id);
    return LIVE_AREA_PAGE_COUNTS.map((pages) => {
      const size = (profile: MarginProfile): Size => {
        const box = contentBox({ trim, pageCount: pages, pageNumber: 1, bleed: false, profile });
        return { width: ptToIn(box.width), height: ptToIn(box.height) };
      };
      return { trim, band: gutterBand(pages), minimum: size('minimum'), recommended: size('recommended') };
    });
  });
}
