/**
 * KDP paperback royalty and printing-cost rules as data, per marketplace, in that
 * marketplace's currency. Read from KDP's help pages on 26 December 2026 and checked
 * against KDP's royalty calculator (signed out) the same day; where the two disagree the
 * calculator is followed and the comment says so. Human-readable copy: docs/kdp-rules.md.
 * The arithmetic is in ./royalty. Taxes are not modelled; hardcovers are not covered.
 */

import type { InkPaperId, Sourced } from './data';

export const ROYALTY_VERIFIED_ON = '2026-12-26';

export const ROYALTY_SOURCES = {
  royalty: 'https://kdp.amazon.com/en_US/help/topic/G201834330',
  printingCost: 'https://kdp.amazon.com/en_US/help/topic/G201834340',
  expandedDistribution: 'https://kdp.amazon.com/en_US/help/topic/GQTT4W3T5AYK7L45',
} as const;

/** KDP's own estimate tool, which decides. */
export const ROYALTY_CALCULATOR_URL = 'https://kdp.amazon.com/en_US/royalty-calculator';

/** Marketplaces that share a row in KDP's tables. */
export type PriceGroup = 'us' | 'ca' | 'uk' | 'eu' | 'pl' | 'se' | 'au' | 'jp';

export type MarketplaceId = 'us' | 'ca' | 'uk' | 'de' | 'fr' | 'it' | 'es' | 'nl' | 'ie' | 'be' | 'pl' | 'se' | 'au' | 'jp';

export interface Marketplace {
  readonly id: MarketplaceId;
  /** Amazon's site name. */
  readonly name: string;
  readonly currency: string;
  /** Decimal places a list price has. */
  readonly decimals: number;
  readonly group: PriceGroup;
  /** List prices from this one up earn the higher royalty rate; lower ones the lower rate. */
  readonly highRateFrom: number;
  readonly maxListPrice: number;
}

interface GroupPrices {
  readonly currency: string;
  readonly decimals: number;
  readonly highRateFrom: number;
  readonly maxListPrice: number;
}

/**
 * Thresholds from the royalty page (KDP's price troubleshooting page still shows an older
 * Swedish threshold; the royalty page and calculator agree on this one). Maximums from the
 * printing cost page.
 */
const GROUPS: Record<PriceGroup, GroupPrices> = {
  us: { currency: 'USD', decimals: 2, highRateFrom: 9.99, maxListPrice: 250 },
  ca: { currency: 'CAD', decimals: 2, highRateFrom: 13.99, maxListPrice: 350 },
  uk: { currency: 'GBP', decimals: 2, highRateFrom: 7.99, maxListPrice: 250 },
  eu: { currency: 'EUR', decimals: 2, highRateFrom: 9.99, maxListPrice: 250 },
  pl: { currency: 'PLN', decimals: 2, highRateFrom: 40, maxListPrice: 1200 },
  se: { currency: 'SEK', decimals: 2, highRateFrom: 110, maxListPrice: 2500 },
  au: { currency: 'AUD', decimals: 2, highRateFrom: 13.99, maxListPrice: 350 },
  jp: { currency: 'JPY', decimals: 0, highRateFrom: 1000, maxListPrice: 30000 },
};

const market = (id: MarketplaceId, domain: string, group: PriceGroup): Marketplace => ({
  id,
  name: `Amazon.${domain}`,
  group,
  ...GROUPS[group],
});

/** The marketplaces KDP prints paperbacks for (not .com.br, .in or .com.mx). */
export const MARKETPLACES: readonly Marketplace[] = [
  market('us', 'com', 'us'),
  market('ca', 'ca', 'ca'),
  market('uk', 'co.uk', 'uk'),
  market('de', 'de', 'eu'),
  market('fr', 'fr', 'eu'),
  market('it', 'it', 'eu'),
  market('es', 'es', 'eu'),
  market('nl', 'nl', 'eu'),
  market('ie', 'ie', 'eu'),
  market('be', 'com.be', 'eu'),
  market('pl', 'pl', 'pl'),
  market('se', 'se', 'se'),
  market('au', 'com.au', 'au'),
  market('jp', 'co.jp', 'jp'),
];

/** Royalty rates on Amazon marketplaces, and through Expanded Distribution. */
export const ROYALTY_RATES: Sourced & { readonly high: number; readonly low: number; readonly expanded: number } = {
  sourceUrl: ROYALTY_SOURCES.royalty,
  verifiedOn: ROYALTY_VERIFIED_ON,
  verified: true,
  high: 0.6,
  low: 0.5,
  expanded: 0.4,
};

/** A fixed cost for the whole book: [regular trim, large trim]. */
type Flat = readonly [regular: number, large: number];
/** Fixed cost plus a cost per page: [regular fixed, regular per page, large fixed, large per page]. */
type PerPage = readonly [fixed: number, perPage: number, largeFixed: number, largePerPage: number];

export interface PrintingTable {
  /** The first page count charged per page; below it the flat cost applies. */
  readonly perPageFrom: number;
  /** Amazon.com.au's own, where it differs. */
  readonly perPageFromAu?: number;
  /** Null for inks with no flat band. */
  readonly flat: Readonly<Record<PriceGroup, Flat>> | null;
  /** A marketplace missing here doesn't offer the ink. */
  readonly perPage: Readonly<Partial<Record<PriceGroup, PerPage>>>;
}

/*
 * Black ink, white or cream paper. The help page's two bands both include 110 pages, and it keeps
 * 108 pages on Amazon.com.au in the fixed band; KDP's calculator charges both per page, so we do too.
 */
const BLACK: PrintingTable = {
  perPageFrom: 110,
  perPageFromAu: 108,
  flat: {
    us: [2.3, 2.84],
    ca: [2.99, 3.53],
    uk: [1.93, 2.15],
    eu: [2.05, 2.48],
    pl: [9.58, 11.61],
    se: [22.84, 27.67],
    au: [4.74, 5.28],
    jp: [422, 530],
  },
  perPage: {
    us: [1, 0.012, 1, 0.017],
    ca: [1.26, 0.016, 1.26, 0.021],
    uk: [0.85, 0.01, 0.85, 0.012],
    eu: [0.75, 0.012, 0.75, 0.016],
    pl: [3.51, 0.056, 3.51, 0.075],
    se: [8.37, 0.134, 8.37, 0.179],
    au: [2.42, 0.022, 2.42, 0.027],
    jp: [206, 2, 206, 3],
  },
};

/*
 * The help page puts the groundwood flat band at 24–112 pages. KDP's calculator already
 * charges per page at 110 and 112 (108 on Amazon.com.au), like white paper; we follow it,
 * which gives the slightly higher cost. It also rounds Japan's flat costs (help page:
 * 411.20 and 513.80 JPY) to whole yen.
 */
const GROUNDWOOD: PrintingTable = {
  perPageFrom: 110,
  perPageFromAu: 108,
  flat: {
    us: [2.23, 2.75],
    ca: [2.9, 3.42],
    uk: [1.88, 2.08],
    eu: [1.98, 2.39],
    pl: [9.26, 11.21],
    se: [22.12, 26.74],
    au: [4.62, 5.14],
    jp: [411, 514],
  },
  perPage: {
    us: [1, 0.0114, 1, 0.0162],
    ca: [1.26, 0.0152, 1.26, 0.02],
    uk: [0.85, 0.0095, 0.85, 0.0114],
    eu: [0.75, 0.0114, 0.75, 0.0152],
    pl: [3.51, 0.0532, 3.51, 0.0713],
    se: [8.37, 0.1273, 8.37, 0.1701],
    au: [2.42, 0.0209, 2.42, 0.0257],
    jp: [206, 1.9, 206, 2.85],
  },
};

const PREMIUM: PrintingTable = {
  perPageFrom: 42,
  flat: {
    us: [3.6, 4.2],
    ca: [4.66, 5.26],
    uk: [2.59, 3.24],
    eu: [2.85, 3.61],
    pl: [12.86, 15.32],
    se: [30.65, 36.51],
    au: [5.82, 6.42],
    jp: [475, 475],
  },
  perPage: {
    us: [1, 0.065, 1, 0.08],
    ca: [1.26, 0.085, 1.26, 0.1],
    uk: [0.85, 0.0435, 0.85, 0.0598],
    eu: [0.75, 0.0525, 0.75, 0.0715],
    pl: [3.51, 0.267, 3.51, 0.337],
    se: [8.37, 0.636, 8.37, 0.804],
    au: [2.42, 0.085, 2.42, 0.1],
    jp: [206, 4, 206, 5],
  },
};

/** No flat band, and no Amazon.com.au row: KDP doesn't print standard colour there. */
const STANDARD: PrintingTable = {
  perPageFrom: 72,
  flat: null,
  perPage: {
    us: [1, 0.0255, 1, 0.0402],
    ca: [1.26, 0.037, 1.26, 0.052],
    uk: [0.85, 0.02, 0.85, 0.027],
    eu: [0.75, 0.024, 0.75, 0.035],
    pl: [3.51, 0.112, 3.51, 0.164],
    se: [8.37, 0.268, 8.37, 0.3691],
    jp: [206, 3.5, 206, 4.5],
  },
};

export const PRINTING_COSTS: Sourced & { readonly tables: Readonly<Record<InkPaperId, PrintingTable>> } = {
  sourceUrl: ROYALTY_SOURCES.printingCost,
  verifiedOn: ROYALTY_VERIFIED_ON,
  verified: true,
  tables: {
    'black-white': BLACK,
    'black-cream': BLACK,
    'black-groundwood': GROUNDWOOD,
    'standard-color': STANDARD,
    'premium-color': PREMIUM,
  },
};

const ED_SMALL = ['5x8', '5.25x8', '5.5x8.5', '6x9'];
const ED_WIDE = ['5.06x7.81', '6.14x9.21', '6.69x9.61', '7x10', '7.44x9.69', '7.5x9.25', '8x10'];

/**
 * Expanded Distribution: its distributors work in the US and the UK, at those
 * marketplaces' list prices, and take only these trim sizes per ink and paper. The help
 * page's chart and KDP's calculator data agree. Books in Japanese, Hebrew or Yiddish, and
 * some kinds of content, aren't eligible; see the help page.
 */
export const EXPANDED_DISTRIBUTION: Sourced & {
  readonly marketplaces: readonly MarketplaceId[];
  readonly trims: Readonly<Record<InkPaperId, readonly string[]>>;
} = {
  sourceUrl: ROYALTY_SOURCES.expandedDistribution,
  verifiedOn: ROYALTY_VERIFIED_ON,
  verified: true,
  marketplaces: ['us', 'uk'],
  trims: {
    'black-white': [...ED_SMALL, ...ED_WIDE, '8.5x11'],
    'black-cream': ED_SMALL,
    'black-groundwood': ED_SMALL,
    'standard-color': [...ED_SMALL, ...ED_WIDE, '8.5x8.5', '8.5x11'],
    'premium-color': ['5.5x8.5', '6x9', '6.14x9.21', '7x10', '8x10', '8.5x8.5', '8.5x11'],
  },
};
