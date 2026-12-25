/**
 * KDP print rules as data, in inches unless a name says otherwise. Every table carries
 * the help page it came from and the date it was last checked; `verified: false` marks a
 * value kept from an older source because the page could not be re-checked.
 * Human-readable copy: docs/kdp-rules.md.
 */

import { formatDimensions } from './units';

export const VERIFIED_ON = '2026-10-26';

/**
 * The cover rules (cover, spine factors, barcode box) were checked again for the cover
 * template (T23); the interior and trim tables keep VERIFIED_ON.
 */
export const COVER_VERIFIED_ON = '2026-11-10';

export const SOURCES = {
  margins: 'https://kdp.amazon.com/en_US/help/topic/GVBQ3CMEQW3W2VL6',
  printOptions: 'https://kdp.amazon.com/en_US/help/topic/G201834180',
  cover: 'https://kdp.amazon.com/help/topic/G201953020',
  submission: 'https://kdp.amazon.com/help/topic/G201857950',
  lowContent: 'https://kdp.amazon.com/en_US/help/topic/GGE5T76TWKA85DJM',
  /** Printing cost tables: large trims are priced higher. Prices are not stored. */
  printingCost: 'https://kdp.amazon.com/en_US/help/topic/G201834340',
  /** Barcodes: the rules for a barcode you supply yourself. */
  barcodes: 'https://kdp.amazon.com/en_US/help/topic/G5HDYGP4BXLX4RUW',
  /** Formatting issues: how many blank pages in a row KDP allows. */
  blankPages: 'https://kdp.amazon.com/en_US/help/topic/G201834260',
} as const;

/** KDP's cover calculator and template generator, linked from the cover help page. */
export const COVER_TEMPLATE_URL = 'https://kdp.amazon.com/cover-calculator';

export interface Sourced {
  readonly sourceUrl: string;
  readonly verifiedOn: string;
  readonly verified: boolean;
}

/** Binding types. Phase 2 adds 'hardcover' (own trims, 75–550 pages, own cover rules). */
export type Binding = 'paperback';

export type InkPaperId =
  | 'black-white'
  | 'black-cream'
  | 'black-groundwood'
  | 'standard-color'
  | 'premium-color';

export interface InkPaper {
  readonly id: InkPaperId;
  readonly label: string;
  readonly ink: 'black' | 'standard-color' | 'premium-color';
  readonly paper: 'white' | 'cream' | 'groundwood';
  /** Spine width added per page, in inches. */
  readonly spinePerPage: number;
}

export const INK_PAPERS: Sourced & { readonly types: readonly InkPaper[] } = {
  // Cover page splits standard and premium colour; the submission page adds groundwood.
  sourceUrl: SOURCES.cover,
  verifiedOn: COVER_VERIFIED_ON,
  verified: true,
  types: [
    { id: 'black-white', label: 'Black ink, white paper', ink: 'black', paper: 'white', spinePerPage: 0.002252 },
    { id: 'black-cream', label: 'Black ink, cream paper', ink: 'black', paper: 'cream', spinePerPage: 0.0025 },
    {
      id: 'black-groundwood',
      label: 'Black ink, groundwood paper',
      ink: 'black',
      paper: 'groundwood',
      spinePerPage: 0.00235,
    },
    {
      id: 'standard-color',
      label: 'Standard colour ink, white paper',
      ink: 'standard-color',
      paper: 'white',
      spinePerPage: 0.002252,
    },
    {
      id: 'premium-color',
      label: 'Premium colour ink, white paper',
      ink: 'premium-color',
      paper: 'white',
      spinePerPage: 0.002347,
    },
  ],
};

export interface PageLimits {
  readonly min: number;
  readonly max: number;
}

export interface TrimSize {
  readonly id: string;
  readonly label: string;
  readonly binding: Binding;
  readonly width: number;
  readonly height: number;
  /** Large trims (wider than 6.12" or taller than 9") cost more to print. */
  readonly large: boolean;
  /** Page limits per ink and paper; null where KDP doesn't offer that combination. */
  readonly pageLimits: Readonly<Record<InkPaperId, PageLimits | null>>;
}

export const LARGE_TRIM: Sourced & { readonly maxRegularWidth: number; readonly maxRegularHeight: number } = {
  sourceUrl: SOURCES.margins,
  verifiedOn: VERIFIED_ON,
  verified: true,
  maxRegularWidth: 6.12,
  maxRegularHeight: 9,
};

type LimitRow = readonly [
  white: number,
  cream: number,
  groundwood: number,
  standardColor: number | null,
  premiumColor: number,
];

function trim(width: number, height: number, large: boolean, max: LimitRow): TrimSize {
  const [white, cream, groundwood, standardColor, premiumColor] = max;
  return {
    id: `${width}x${height}`,
    label: formatDimensions(width, height, 'in'),
    binding: 'paperback',
    width,
    height,
    large,
    pageLimits: {
      'black-white': { min: 24, max: white },
      'black-cream': { min: 24, max: cream },
      'black-groundwood': { min: 24, max: groundwood },
      'standard-color': standardColor === null ? null : { min: 72, max: standardColor },
      'premium-color': { min: 24, max: premiumColor },
    },
  };
}

const FULL: LimitRow = [828, 776, 812, 600, 828];
const SQUARE_825: LimitRow = [800, 750, 784, 600, 800];
const BIG_85: LimitRow = [590, 550, 578, 600, 590];

/**
 * US paperback trims (kdp.amazon.com), in KDP's order. The print options page currently
 * lists only 5 × 8 in its US paperback table; the margins and submission pages carry the
 * full table and agree with each other.
 */
export const PAPERBACK_TRIMS: Sourced & { readonly trims: readonly TrimSize[] } = {
  sourceUrl: SOURCES.margins,
  verifiedOn: VERIFIED_ON,
  verified: true,
  trims: [
    trim(5, 8, false, FULL),
    trim(5.06, 7.81, false, FULL),
    trim(5.25, 8, false, FULL),
    trim(5.5, 8.5, false, FULL),
    trim(6, 9, false, FULL),
    trim(6.14, 9.21, true, FULL),
    trim(6.69, 9.61, true, FULL),
    trim(7, 10, true, FULL),
    trim(7.44, 9.69, true, FULL),
    trim(7.5, 9.25, true, FULL),
    trim(8, 10, true, FULL),
    trim(8.25, 6, true, SQUARE_825),
    trim(8.25, 8.25, true, SQUARE_825),
    trim(8.5, 8.5, true, BIG_85),
    trim(8.5, 11, true, BIG_85),
    trim(8.27, 11.69, true, [780, 730, 764, null, 590]),
  ],
};

export interface GutterBand {
  readonly minPages: number;
  readonly maxPages: number;
  readonly gutter: number;
}

export const GUTTER_BANDS: Sourced & { readonly bands: readonly GutterBand[] } = {
  sourceUrl: SOURCES.margins,
  verifiedOn: VERIFIED_ON,
  verified: true,
  bands: [
    { minPages: 24, maxPages: 150, gutter: 0.375 },
    { minPages: 151, maxPages: 300, gutter: 0.5 },
    { minPages: 301, maxPages: 500, gutter: 0.625 },
    { minPages: 501, maxPages: 700, gutter: 0.75 },
    { minPages: 701, maxPages: 828, gutter: 0.875 },
  ],
};

/** Minimum top, bottom and outside margins, measured from the edge of the PDF page. */
export const EDGE_MARGINS: Sourced & { readonly noBleed: number; readonly bleed: number } = {
  sourceUrl: SOURCES.margins,
  verifiedOn: VERIFIED_ON,
  verified: true,
  noBleed: 0.25,
  bleed: 0.375,
};

export const INTERIOR: Sourced & {
  /** Added to the top, bottom and outside edge: page = trim + 1× width, + 2× height. */
  readonly bleed: number;
  readonly minFontSizePt: number;
  readonly minLineWidthPt: number;
  readonly minGrayscaleFill: number;
  readonly minImageDpi: number;
} = {
  sourceUrl: SOURCES.submission,
  verifiedOn: VERIFIED_ON,
  verified: true,
  bleed: 0.125,
  minFontSizePt: 7,
  minLineWidthPt: 0.75,
  minGrayscaleFill: 0.1,
  minImageDpi: 300,
};

export const COVER: Sourced & {
  readonly bleed: number;
  /** Front and back text stays at least this far inside the trim lines. */
  readonly textSafeInset: number;
  /** Space between spine text and each spine edge. */
  readonly spineTextClearance: number;
  /** Binding variance either side of each fold line. */
  readonly foldVariance: number;
  /** Borders (not recommended) must reach at least this far inside the trim line. */
  readonly minBorderInset: number;
  readonly spineTextMinPages: number;
  readonly coverCreatorSpineTextMinPages: number;
  readonly minFontSizePt: number;
  readonly minImageDpi: number;
  /** Larger cover files won't convert. */
  readonly maxFileMb: number;
  readonly recommendedFileMb: number;
} = {
  sourceUrl: SOURCES.cover,
  verifiedOn: COVER_VERIFIED_ON,
  verified: true,
  bleed: 0.125,
  textSafeInset: 0.125,
  spineTextClearance: 0.0625,
  foldVariance: 0.0625,
  minBorderInset: 0.25,
  spineTextMinPages: 79,
  coverCreatorSpineTextMinPages: 80,
  minFontSizePt: 7,
  minImageDpi: 300,
  maxFileMb: 650,
  recommendedFileMb: 40,
};

/**
 * The white box KDP prints its ISBN barcode in when you don't supply one. The low-content
 * page gives the size and corner; neither it nor the paperback cover page gives an offset
 * from the trim or spine for KDP's own box (the 0.76" and 0.25" offsets on KDP's hardcover
 * page are for hardcovers only). Where we draw it comes from OWN_BARCODE.
 */
export const BARCODE: Sourced & {
  readonly width: number;
  readonly height: number;
  readonly panel: 'back';
  readonly corner: 'bottom-right';
} = {
  sourceUrl: SOURCES.lowContent,
  verifiedOn: COVER_VERIFIED_ON,
  verified: true,
  width: 2,
  height: 1.2,
  panel: 'back',
  corner: 'bottom-right',
};

/**
 * A barcode you supply yourself must be at least this far from the spine (the fold line) and
 * from the trim. Our template and diagram draw the box exactly there.
 */
export const OWN_BARCODE: Sourced & { readonly minInset: number } = {
  sourceUrl: SOURCES.barcodes,
  verifiedOn: '2026-12-25',
  verified: true,
  minInset: 0.25,
};

/** The most blank pages in a row KDP allows in a manuscript. */
export const BLANK_PAGES: Sourced & {
  /** At the start or in the middle of a book. */
  readonly maxInRow: number;
  readonly maxAtEnd: number;
} = {
  sourceUrl: SOURCES.blankPages,
  verifiedOn: '2026-12-23',
  verified: true,
  maxInRow: 4,
  maxAtEnd: 10,
};
