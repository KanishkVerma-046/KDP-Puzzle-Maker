import {
  expandedDistribution,
  expandedMinListPrice,
  formatPages,
  getMarketplace,
  getTrim,
  MARKETPLACES,
  minListPrice,
  nbspUnits,
  NBSP,
  PAPERBACK_TRIMS,
  parseMoney,
  printingCost,
  roundMoney,
  royalty,
  royaltyRate,
  type InkPaperId,
  type MarketplaceId,
} from '@lib/kdp';
import { checkBook, paperFromParam, paperParam } from './book';

/*
 * KDP paperback royalty calculator: URL state, checks, results, the price comparison and
 * the build-time table as pure functions. Every rate and price comes from @lib/kdp. The
 * island (src/components/tools/royalty) only wires these to signals and the DOM.
 */

export interface RoyaltySettings {
  market: MarketplaceId;
  pages: string;
  paper: InkPaperId;
  trim: string;
  /** The list price as typed, in the marketplace's currency, without tax. */
  price: string;
  /** Also show the Expanded Distribution royalty. */
  expanded: boolean;
}

/** The first price at the higher rate: a sensible start in any currency. */
export const defaultPrice = (market: MarketplaceId): string => String(getMarketplace(market).highRateFrom);

export const ROYALTY_DEFAULTS: RoyaltySettings = {
  market: 'us',
  pages: '120',
  paper: 'black-white',
  trim: '8.5x11',
  price: defaultPrice('us'),
  expanded: false,
};

const MARKET_IDS = new Set<string>(MARKETPLACES.map((m) => m.id));
const TRIM_IDS = new Set(PAPERBACK_TRIMS.trims.map((t) => t.id));
/** Longest page count and price kept from a URL. */
const PAGES_PARAM = /^\d{1,4}$/;
const PRICE_PARAM = /^[\d.,]{1,9}$/;

/** Reads settings from a query string. Unknown or invalid values quietly fall back to the defaults. */
export function parseRoyaltySearch(search: string): RoyaltySettings {
  const params = new URLSearchParams(search);
  const marketParam = params.get('market') ?? '';
  const market = MARKET_IDS.has(marketParam) ? (marketParam as MarketplaceId) : ROYALTY_DEFAULTS.market;
  const pages = params.get('pages') ?? '';
  const trim = params.get('trim') ?? '';
  const price = params.get('price') ?? '';
  return {
    market,
    pages: PAGES_PARAM.test(pages) ? String(Number(pages)) : ROYALTY_DEFAULTS.pages,
    paper: paperFromParam(params.get('paper')) ?? ROYALTY_DEFAULTS.paper,
    trim: TRIM_IDS.has(trim) ? trim : ROYALTY_DEFAULTS.trim,
    price: PRICE_PARAM.test(price) ? price : defaultPrice(market),
    expanded: params.get('expanded') === '1',
  };
}

export function royaltySearch(settings: RoyaltySettings): string {
  const params = new URLSearchParams({ market: settings.market });
  const pages = settings.pages.trim();
  if (PAGES_PARAM.test(pages)) params.set('pages', String(Number(pages)));
  params.set('paper', paperParam(settings.paper));
  params.set('trim', settings.trim);
  const price = settings.price.trim();
  if (PRICE_PARAM.test(price)) params.set('price', price);
  if (settings.expanded) params.set('expanded', '1');
  return `?${params}`;
}

const numberFormats = new Map<number, Intl.NumberFormat>();

/** "4.00 USD", "30,000 JPY": the currency code says which dollar. */
export function formatMoney(market: MarketplaceId, amount: number): string {
  const { currency, decimals } = getMarketplace(market);
  let format = numberFormats.get(decimals);
  if (!format) {
    format = new Intl.NumberFormat('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    numberFormats.set(decimals, format);
  }
  return `${format.format(roundMoney(market, amount)).replace('-', '−')}${NBSP}${currency}`;
}

/** "60%". */
export const formatRate = (rate: number): string => `${Math.round(rate * 100)}%`;

export interface ComparisonRow {
  price: number;
  rate: number;
  royalty: number;
  /** Expanded Distribution royalty; null when not shown or the price is too low for it. */
  expanded: number | null;
  yours: boolean;
}

export type ExpandedResult =
  | { ok: true; minPrice: number; royalty: number | null }
  | { ok: false; message: string };

export interface RoyaltyResult {
  market: MarketplaceId;
  /** As entered; the cost is for this many, as KDP's calculator takes it. */
  pages: number;
  /** For an odd count whose printed (even) book would cost more: that book. */
  evenBook: { pages: number; cost: number } | null;
  large: boolean;
  cost: number;
  /** The cost's two parts, as KDP lists them; perPage is 0 for short books. */
  fixed: number;
  perPage: number;
  minPrice: number;
  maxPrice: number;
  /** The entered price, when KDP would take it. */
  price: number | null;
  priceError: string | undefined;
  rate: number | null;
  royalty: number | null;
  /** At a lower-rate price: what the first higher-rate price would pay, when that is more. */
  atThreshold: { price: number; royalty: number } | null;
  /** Null when not asked for. */
  expanded: ExpandedResult | null;
  comparison: ComparisonRow[];
}

export type RoyaltyOutcome =
  | { ok: true; result: RoyaltyResult }
  | { ok: false; field: 'pages' | 'paper'; message: string };

/** Round prices to compare, per currency. Our choice, not KDP's. */
const COMPARE: Record<string, readonly number[]> = {
  USD: [6.99, 7.99, 8.99, 12.99, 14.99],
  EUR: [6.99, 7.99, 8.99, 12.99, 14.99],
  GBP: [5.99, 6.99, 8.99, 9.99, 12.99],
  CAD: [9.99, 11.99, 16.99, 19.99],
  AUD: [9.99, 11.99, 16.99, 19.99],
  PLN: [29, 34, 49, 59],
  SEK: [79, 89, 129, 149],
  JPY: [800, 900, 1200, 1500],
};

const oneStepBelow = (market: MarketplaceId, price: number) => roundMoney(market, price - 10 ** -getMarketplace(market).decimals);

function priceError(market: MarketplaceId, raw: string, price: number | null, min: number): string | undefined {
  const { currency, decimals, maxListPrice, name } = getMarketplace(market);
  if (raw.trim() === '') return `Enter your list price in ${currency}.`;
  if (price === null) {
    return decimals === 0
      ? `Enter a price in whole yen, such as ${defaultPrice(market)}.`
      : `Enter a price such as ${defaultPrice(market)}.`;
  }
  if (price < min) return `KDP takes no less than ${formatMoney(market, min)} for this book on ${name}.`;
  if (price > maxListPrice) return `KDP takes no more than ${formatMoney(market, maxListPrice)} on ${name}.`;
  return undefined;
}

export function calculateRoyalty(settings: RoyaltySettings): RoyaltyOutcome {
  const { market, paper, trim } = settings;
  const { name, maxListPrice, highRateFrom } = getMarketplace(market);
  // The ink first: no page count helps where KDP doesn't print it.
  const probe = printingCost(market, paper, trim, 0);
  if (!probe.ok && probe.reason === 'marketplace') {
    return {
      ok: false,
      field: 'paper',
      message: `KDP doesn’t print standard colour ink on ${name}. Choose another ink or marketplace.`,
    };
  }
  const book = checkBook({ pages: settings.pages, paper, trim, units: 'in' });
  if (!book.ok) return book;
  const costed = printingCost(market, paper, trim, book.pages);
  if (!costed.ok) throw new Error(`No printing cost: ${costed.reason}`);
  const { cost, large, fixed, perPage } = costed;
  const even = printingCost(market, paper, trim, book.printedPages);
  const evenBook = even.ok && even.cost !== cost ? { pages: book.printedPages, cost: even.cost } : null;

  const minPrice = minListPrice(market, cost);
  const entered = parseMoney(market, settings.price);
  const error = priceError(market, settings.price, entered, minPrice);
  const price = error ? null : entered;
  const earned = price === null ? null : royalty(market, price, cost);

  let atThreshold: RoyaltyResult['atThreshold'] = null;
  if (price !== null && price < highRateFrom) {
    const there = royalty(market, highRateFrom, cost);
    if (there > earned!) atThreshold = { price: highRateFrom, royalty: there };
  }

  let expanded: ExpandedResult | null = null;
  let expandedFrom = Infinity;
  if (settings.expanded) {
    const offered = expandedDistribution(market, paper, trim);
    if (offered.ok) {
      expandedFrom = Math.max(minPrice, expandedMinListPrice(market, cost));
      expanded = {
        ok: true,
        minPrice: expandedFrom,
        royalty: price !== null && price >= expandedFrom ? royalty(market, price, cost, true) : null,
      };
    } else {
      expanded = {
        ok: false,
        message:
          offered.reason === 'marketplace'
            ? 'Expanded Distribution works from Amazon.com and Amazon.co.uk list prices only.'
            : nbspUnits(`Expanded Distribution doesn’t take ${getTrim(trim).label} with this ink and paper.`),
      };
    }
  }

  const points = new Set([
    minPrice,
    oneStepBelow(market, highRateFrom),
    highRateFrom,
    ...COMPARE[getMarketplace(market).currency]!,
    ...(price === null ? [] : [price]),
  ]);
  const comparison = [...points]
    .filter((p) => p >= minPrice && p <= maxListPrice)
    .sort((a, b) => a - b)
    .map((p) => ({
      price: p,
      rate: royaltyRate(market, p),
      royalty: royalty(market, p, cost),
      expanded: p >= expandedFrom ? royalty(market, p, cost, true) : null,
      yours: p === price,
    }));

  return {
    ok: true,
    result: {
      market,
      pages: book.pages,
      evenBook,
      large,
      cost,
      fixed,
      perPage,
      minPrice,
      maxPrice: maxListPrice,
      price,
      priceError: error,
      rate: price === null ? null : royaltyRate(market, price),
      royalty: earned,
      atThreshold,
      expanded,
      comparison,
    },
  };
}

/** Short text for the polite live region. */
export function royaltyAnnouncement(outcome: RoyaltyOutcome): string {
  if (!outcome.ok) return outcome.message;
  const r = outcome.result;
  const plain = (amount: number) => formatMoney(r.market, amount).replaceAll(NBSP, ' ');
  if (r.royalty === null) return `${r.priceError!.replaceAll(NBSP, ' ')} Printing cost ${plain(r.cost)}.`;
  return `Royalty ${plain(r.royalty)} per sale. Printing cost ${plain(r.cost)}.`;
}

/** Plain-text summary for "Copy result". `pageUrl` is the calculator's absolute URL without a query. */
export function royaltySummary(result: RoyaltyResult, settings: RoyaltySettings, pageUrl: string): string {
  const money = (amount: number) => formatMoney(result.market, amount);
  return [
    result.royalty === null
      ? result.priceError
      : `Royalty: ${money(result.royalty)} per sale at ${money(result.price!)} (${formatRate(result.rate!)})`,
    `Printing cost: ${money(result.cost)}`,
    `List price: ${money(result.minPrice)} to ${money(result.maxPrice)}`,
    `Book: ${formatPages(result.pages)}, ${getTrim(settings.trim).label}, ${getMarketplace(result.market).name}`,
    `${pageUrl}${royaltySearch(settings)}`,
  ].join('\n');
}

export interface RoyaltyTableRow {
  pages: number;
  cost: number;
  minPrice: number;
  royalties: { price: number; royalty: number | null }[];
}

/** The book and prices of the build-time table. */
export const TABLE_BOOK = { market: 'us', paper: 'black-white', trim: ROYALTY_DEFAULTS.trim } as const;
export const TABLE_PRICES = [6.99, 7.99, 9.99, 12.99];
const TABLE_PAGES = [40, 80, 100, 110, 120, 150, 200, 300];

export function royaltyTableRows(): RoyaltyTableRow[] {
  const { market, paper, trim } = TABLE_BOOK;
  return TABLE_PAGES.map((pages) => {
    const costed = printingCost(market, paper, trim, pages);
    if (!costed.ok) throw new Error(`No printing cost for ${pages} pages: ${costed.reason}`);
    const minPrice = minListPrice(market, costed.cost);
    return {
      pages,
      cost: costed.cost,
      minPrice,
      royalties: TABLE_PRICES.map((price) => ({
        price,
        royalty: price < minPrice ? null : royalty(market, price, costed.cost),
      })),
    };
  });
}
