import {
  COVER_INCH_DECIMALS,
  formatLength,
  formatPages,
  getTrim,
  inkPaperPhrase,
  pageLimitsFor,
  PAPERBACK_TRIMS,
  type InkPaperId,
  type PageLimits,
} from '@lib/kdp';

/*
 * Book settings shared by the KDP calculators (spine, cover): URL state, page count
 * validation and length formatting, as pure functions.
 */

export type Units = 'in' | 'mm';

/** What a calculator form holds. `pages` is the raw text of the field. */
export interface BookSettings {
  pages: string;
  paper: InkPaperId;
  trim: string;
  units: Units;
}

export const BOOK_DEFAULTS: BookSettings = { pages: '120', paper: 'black-white', trim: '6x9', units: 'in' };

/** URL parameters other than `units`, which always comes last and only when not inches. */
export type BookParam = 'pages' | 'paper' | 'trim';

/** Short names for the `paper` URL parameter. */
const PAPER_PARAMS: Record<InkPaperId, string> = {
  'black-white': 'white',
  'black-cream': 'cream',
  'black-groundwood': 'groundwood',
  'standard-color': 'standard-color',
  'premium-color': 'premium-color',
};
const PAPER_FROM_PARAM = new Map(Object.entries(PAPER_PARAMS).map(([id, param]) => [param, id as InkPaperId]));

/** The short URL name for a paper (`white`, `cream`, …), and back. */
export const paperParam = (paper: InkPaperId): string => PAPER_PARAMS[paper];
export const paperFromParam = (param: string | null): InkPaperId | undefined => PAPER_FROM_PARAM.get(param ?? '');
const TRIM_IDS = new Set(PAPERBACK_TRIMS.trims.map((t) => t.id));

const WHOLE = /^\d+$/;
/** Longest page count kept from a URL; anything longer is not a book. */
const MAX_URL_DIGITS = 4;

/** Reads settings from a query string. Unknown or invalid values quietly fall back to the defaults. */
export function parseBookSearch(search: string): BookSettings {
  const params = new URLSearchParams(search);
  const pages = params.get('pages') ?? '';
  const paper = PAPER_FROM_PARAM.get(params.get('paper') ?? '');
  const trim = params.get('trim') ?? '';
  const units = params.get('units');
  return {
    pages: WHOLE.test(pages) && pages.length <= MAX_URL_DIGITS ? String(Number(pages)) : BOOK_DEFAULTS.pages,
    paper: paper ?? BOOK_DEFAULTS.paper,
    trim: TRIM_IDS.has(trim) ? trim : BOOK_DEFAULTS.trim,
    units: units === 'mm' || units === 'in' ? units : BOOK_DEFAULTS.units,
  };
}

/** Query string for the settings, e.g. `?pages=120&paper=white&trim=6x9`, plus `&units=mm` when not inches. */
export function bookSearch(
  settings: BookSettings,
  order: readonly BookParam[] = ['pages', 'paper', 'trim'],
): string {
  const params = new URLSearchParams();
  const pages = settings.pages.trim();
  for (const param of order) {
    if (param === 'pages' && WHOLE.test(pages)) params.set('pages', String(Number(pages)));
    if (param === 'paper') params.set('paper', PAPER_PARAMS[settings.paper]);
    if (param === 'trim') params.set('trim', settings.trim);
  }
  if (settings.units !== 'in') params.set('units', settings.units);
  return `?${params}`;
}

export type BookCheck =
  | {
      ok: true;
      /** The page count as entered. */
      pages: number;
      /** Rounded up to even, as KDP prints it. */
      printedPages: number;
      addedBlankPages: number;
      limits: PageLimits;
    }
  | { ok: false; field: 'pages' | 'paper'; message: string };

/** Checks the page count against KDP's limits for the trim and paper, with messages for the form. */
export function checkBook(settings: BookSettings): BookCheck {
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
      message: `${trim.label} isn’t available with ${paper}. Choose another paper or trim size.`,
    };
  }

  const pages = Number(raw);
  const printedPages = pages % 2 === 0 ? pages : pages + 1;
  const range = `It allows ${limits.min} to ${limits.max}.`;
  if (pages < limits.min) {
    return { ok: false, field: 'pages', message: `KDP needs at least ${formatPages(limits.min)} for ${trim.label} on ${paper}. ${range}` };
  }
  if (printedPages > limits.max) {
    return { ok: false, field: 'pages', message: `KDP allows at most ${formatPages(limits.max)} for ${trim.label} on ${paper}. ${range}` };
  }
  return { ok: true, pages, printedPages, addedBlankPages: printedPages - pages, limits };
}

const DECIMALS: Record<Units, number> = { in: COVER_INCH_DECIMALS, mm: 2 };

/** "0.2702 in", "6.86 mm". */
export function formatWidth(inches: number, units: Units): string {
  return formatLength(inches, { unit: units, decimals: DECIMALS[units] });
}

export const otherUnit = (units: Units): Units => (units === 'in' ? 'mm' : 'in');
