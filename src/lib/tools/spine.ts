import {
  COVER,
  formatLength,
  getTrim,
  inkPaperPhrase,
  pageLimitsFor,
  PAPERBACK_TRIMS,
  spineTextAllowed,
  spineWidth,
  type InkPaperId,
  type PageLimits,
} from '@lib/kdp';

/*
 * Spine width calculator: URL state, validation and formatting as pure functions.
 * The island (src/components/tools/spine) only wires these to signals and the DOM.
 */

export type Units = 'in' | 'mm';

/** What the form holds. `pages` is the raw text of the field. */
export interface SpineSettings {
  pages: string;
  paper: InkPaperId;
  trim: string;
  units: Units;
}

export const SPINE_DEFAULTS: SpineSettings = { pages: '120', paper: 'black-white', trim: '6x9', units: 'in' };

/** Short names for the `paper` URL parameter. */
const PAPER_PARAMS: Record<InkPaperId, string> = {
  'black-white': 'white',
  'black-cream': 'cream',
  'black-groundwood': 'groundwood',
  'standard-color': 'standard-color',
  'premium-color': 'premium-color',
};
const PAPER_FROM_PARAM = new Map(Object.entries(PAPER_PARAMS).map(([id, param]) => [param, id as InkPaperId]));
const TRIM_IDS = new Set(PAPERBACK_TRIMS.trims.map((t) => t.id));

const WHOLE = /^\d+$/;
/** Longest page count kept from a URL; anything longer is not a book. */
const MAX_URL_DIGITS = 4;

/** Reads settings from a query string. Unknown or invalid values quietly fall back to the defaults. */
export function parseSpineSearch(search: string): SpineSettings {
  const params = new URLSearchParams(search);
  const pages = params.get('pages') ?? '';
  const paper = PAPER_FROM_PARAM.get(params.get('paper') ?? '');
  const trim = params.get('trim') ?? '';
  const units = params.get('units');
  return {
    pages: WHOLE.test(pages) && pages.length <= MAX_URL_DIGITS ? String(Number(pages)) : SPINE_DEFAULTS.pages,
    paper: paper ?? SPINE_DEFAULTS.paper,
    trim: TRIM_IDS.has(trim) ? trim : SPINE_DEFAULTS.trim,
    units: units === 'mm' || units === 'in' ? units : SPINE_DEFAULTS.units,
  };
}

/** Query string for the settings: `?pages=120&paper=white&trim=6x9`, plus `&units=mm` when not inches. */
export function spineSearch(settings: SpineSettings): string {
  const params = new URLSearchParams();
  const pages = settings.pages.trim();
  if (WHOLE.test(pages)) params.set('pages', String(Number(pages)));
  params.set('paper', PAPER_PARAMS[settings.paper]);
  params.set('trim', settings.trim);
  if (settings.units !== 'in') params.set('units', settings.units);
  return `?${params}`;
}

export interface SpineResult {
  /** The page count as entered. */
  pages: number;
  /** Rounded up to even, as KDP prints it. */
  printedPages: number;
  addedBlankPages: number;
  /** Spine width in inches. */
  width: number;
  limits: PageLimits;
  spineText: {
    allowed: boolean;
    minPages: number;
    coverCreatorMinPages: number;
    clearance: number;
    /** Width left for spine text after the clearance on each side; null when not allowed. */
    usableWidth: number | null;
  };
}

export type SpineOutcome =
  | { ok: true; result: SpineResult }
  | { ok: false; field: 'pages' | 'paper'; message: string };

export function calculateSpine(settings: SpineSettings): SpineOutcome {
  const raw = settings.pages.trim();
  if (raw === '') return { ok: false, field: 'pages', message: 'Enter the number of pages in your book.' };
  if (!WHOLE.test(raw)) return { ok: false, field: 'pages', message: 'Enter a whole number of pages, such as 120.' };

  const trim = getTrim(settings.trim);
  const paper = inkPaperPhrase(settings.paper);
  const limits = pageLimitsFor(trim, settings.paper);
  if (!limits) {
    return {
      ok: false,
      field: 'paper',
      message: `${trim.label} isn't available with ${paper}. Choose another paper or trim size.`,
    };
  }

  const pages = Number(raw);
  const printedPages = pages % 2 === 0 ? pages : pages + 1;
  const range = `It allows ${limits.min} to ${limits.max}.`;
  if (pages < limits.min) {
    return { ok: false, field: 'pages', message: `KDP needs at least ${limits.min} pages for ${trim.label} on ${paper}. ${range}` };
  }
  if (printedPages > limits.max) {
    return { ok: false, field: 'pages', message: `KDP allows at most ${limits.max} pages for ${trim.label} on ${paper}. ${range}` };
  }

  const width = spineWidth(printedPages, settings.paper);
  const rule = spineTextAllowed(printedPages);
  return {
    ok: true,
    result: {
      pages,
      printedPages,
      addedBlankPages: printedPages - pages,
      width,
      limits,
      spineText: {
        allowed: rule.allowed,
        minPages: rule.minPages,
        coverCreatorMinPages: COVER.coverCreatorSpineTextMinPages,
        clearance: COVER.spineTextClearance,
        usableWidth: rule.allowed ? width - 2 * COVER.spineTextClearance : null,
      },
    },
  };
}

const DECIMALS: Record<Units, number> = { in: 4, mm: 2 };

/** "0.2702 in", "6.86 mm". */
export function formatWidth(inches: number, units: Units): string {
  return formatLength(inches, { unit: units, decimals: DECIMALS[units] });
}

/** Width in pixels at KDP's minimum cover resolution (300 DPI), for cover design apps. */
export function spinePixels(inches: number): number {
  return Math.round(inches * COVER.minImageDpi);
}

const otherUnit = (units: Units): Units => (units === 'in' ? 'mm' : 'in');

/** Plain-text summary for "Copy result". `pageUrl` is the calculator's absolute URL without a query. */
export function spineSummary(result: SpineResult, settings: SpineSettings, pageUrl: string): string {
  const { width, spineText } = result;
  const units = settings.units;
  const pages =
    result.addedBlankPages > 0 ? `${result.pages} pages (printed as ${result.printedPages})` : `${result.pages} pages`;
  const text =
    spineText.usableWidth !== null
      ? `allowed, ${formatWidth(spineText.usableWidth, units)} wide after the ${formatLength(spineText.clearance, { unit: units, decimals: DECIMALS[units] })} clearance on each side`
      : `not allowed below ${spineText.minPages} pages`;
  return [
    `Spine width: ${formatWidth(width, units)} (${formatWidth(width, otherUnit(units))}, ${spinePixels(width)} px at ${COVER.minImageDpi} DPI)`,
    `Book: ${pages}, ${getTrim(settings.trim).label}, ${inkPaperPhrase(settings.paper)}`,
    `Spine text: ${text}`,
    `${pageUrl}${spineSearch(settings)}`,
  ].join('\n');
}

/** Short text for the polite live region. */
export function spineAnnouncement(outcome: SpineOutcome, units: Units): string {
  if (!outcome.ok) return outcome.message;
  const { result } = outcome;
  const forPages = result.addedBlankPages > 0 ? ` for ${result.printedPages} pages` : '';
  const text = result.spineText.allowed ? 'Spine text allowed.' : 'Spine text not allowed.';
  return `Spine width ${formatWidth(result.width, units)}${forPages}. ${text}`;
}

export interface SpineTableRow {
  pages: number;
  white: number;
  /** null above the highest cream page count KDP allows. */
  cream: number | null;
  spineText: boolean;
}

/** Round page counts in the build-time table, between the KDP minimum and maximum. */
const TABLE_PAGE_COUNTS = [50, 100, 120, 150, 200, 250, 300, 350, 400, 500, 600, 700];

/**
 * Rows for the build-time spine table (white and cream paper): the KDP minimum, the
 * counts either side of the spine text minimum, round counts, and the highest cream
 * and white maximums over all trims.
 */
export function spineTableRows(): SpineTableRow[] {
  const limitsFor = (paper: InkPaperId) => PAPERBACK_TRIMS.trims.map((t) => t.pageLimits[paper]!);
  const white = limitsFor('black-white');
  const creamMax = Math.max(...limitsFor('black-cream').map((l) => l.max));
  const min = Math.min(...white.map((l) => l.min));
  const max = Math.max(...white.map((l) => l.max));
  const even = (n: number) => n + (n % 2);
  const counts = new Set(
    [min, COVER.spineTextMinPages - 1, COVER.spineTextMinPages + 1, ...TABLE_PAGE_COUNTS, creamMax, max]
      .map(even)
      .filter((n) => n >= min && n <= max),
  );
  return [...counts]
    .sort((a, b) => a - b)
    .map((pages) => ({
      pages,
      white: spineWidth(pages, 'black-white'),
      cream: pages <= creamMax ? spineWidth(pages, 'black-cream') : null,
      spineText: spineTextAllowed(pages).allowed,
    }));
}
