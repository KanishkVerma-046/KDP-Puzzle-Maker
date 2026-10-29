import type { InkPaperId, TrimSize } from './data';
import { EDGE_MARGINS, GUTTER_BANDS, INTERIOR, SOURCES } from './data';
import type { Margins, Size } from './margins';
import { gutterFor, interiorPageSize, outsideMarginFor } from './margins';
import { assertWholePageCount, inkPaperPhrase, pageLimitsFor } from './trims';
import { formatDimensions, formatLength, formatPages, roundForDisplay, withUnit } from './units';

export interface InteriorSpec {
  readonly trim: TrimSize;
  readonly pageCount: number;
  readonly paper: InkPaperId;
  readonly bleed: boolean;
  /** PDF page size in inches. */
  readonly pageSize: Size;
  readonly margins: Margins;
  /** Smallest font size used, in points. */
  readonly minFontSize?: number;
  /** Thinnest line drawn, in points. */
  readonly minLineWidth?: number;
}

export type InteriorIssueCode =
  | 'page-count-odd'
  | 'page-count-too-low'
  | 'page-count-too-high'
  | 'ink-paper-unavailable'
  | 'page-size-mismatch'
  | 'gutter-too-small'
  | 'outside-margin-too-small'
  | 'top-margin-too-small'
  | 'bottom-margin-too-small'
  | 'font-too-small'
  | 'line-too-thin';

export interface InteriorIssue {
  readonly code: InteriorIssueCode;
  /** What is wrong, with the numbers involved. */
  readonly message: string;
  /** The KDP rule it breaks. */
  readonly rule: string;
  readonly sourceUrl: string;
}

/** Page sizes may differ from the exact value by this much (float and point rounding). */
const PAGE_SIZE_TOLERANCE = 0.001;
/** Margins at exactly KDP's minimum pass despite float error. */
const EPS = 1e-9;

const fmt = (inches: number) => formatLength(inches);
const fmtSize = ({ width, height }: Size) => formatDimensions(roundForDisplay(width, 3), roundForDisplay(height, 3), 'in');

const RULES = {
  evenPages: 'KDP prints an even number of pages and rounds odd page counts up.',
  pageLimits: 'Page count limits depend on the trim size and the ink and paper type.',
  pageSize: `The page size is the trim size; bleed adds ${fmt(INTERIOR.bleed)} to the width and ${fmt(2 * INTERIOR.bleed)} to the height.`,
  gutter: `Inside margin by page count: ${GUTTER_BANDS.bands
    .map((b) => `${withUnit(`${b.minPages}–${b.maxPages}`, 'pages')} ${fmt(b.gutter)}`)
    .join(', ')}.`,
  edges: `Top, bottom and outside margins: at least ${fmt(EDGE_MARGINS.noBleed)} without bleed, ${fmt(EDGE_MARGINS.bleed)} with bleed.`,
  font: `Minimum font size: ${withUnit(INTERIOR.minFontSizePt, 'pt')}.`,
  line: `Minimum line weight: ${withUnit(INTERIOR.minLineWidthPt, 'pt')}.`,
} as const;

/** Checks an interior against KDP's rules. The book builder runs this before every export. */
export function validateInterior(spec: InteriorSpec): { ok: boolean; issues: InteriorIssue[] } {
  const { trim, pageCount, paper, bleed, pageSize, margins } = spec;
  assertWholePageCount(pageCount);
  const issues: InteriorIssue[] = [];
  const add = (code: InteriorIssueCode, message: string, rule: string, sourceUrl: string) =>
    issues.push({ code, message, rule, sourceUrl });

  if (pageCount % 2 !== 0) {
    add(
      'page-count-odd',
      `The page count is ${pageCount}; add 1 blank page to make it ${pageCount + 1}.`,
      RULES.evenPages,
      SOURCES.submission,
    );
  }
  const limits = pageLimitsFor(trim, paper);
  if (!limits) {
    add(
      'ink-paper-unavailable',
      `${trim.label} is not available with ${inkPaperPhrase(paper)}.`,
      RULES.pageLimits,
      SOURCES.margins,
    );
  } else {
    const range = `${trim.label} with ${inkPaperPhrase(paper)} allows ${withUnit(`${limits.min}–${limits.max}`, 'pages')}`;
    if (pageCount < limits.min) {
      add('page-count-too-low', `The book has ${formatPages(pageCount)}; ${range}.`, RULES.pageLimits, SOURCES.margins);
    } else if (pageCount + (pageCount % 2) > limits.max) {
      add('page-count-too-high', `The book has ${formatPages(pageCount)}; ${range}.`, RULES.pageLimits, SOURCES.margins);
    }
  }

  const expected = interiorPageSize(trim, { bleed });
  if (
    Math.abs(pageSize.width - expected.width) > PAGE_SIZE_TOLERANCE ||
    Math.abs(pageSize.height - expected.height) > PAGE_SIZE_TOLERANCE
  ) {
    add(
      'page-size-mismatch',
      `The page size is ${fmtSize(pageSize)}; ${trim.label} ${bleed ? 'with' : 'without'} bleed needs ${fmtSize(expected)}.`,
      RULES.pageSize,
      SOURCES.margins,
    );
  }

  const { bands } = GUTTER_BANDS;
  if (pageCount >= bands[0].minPages && pageCount <= bands.at(-1)!.maxPages) {
    const gutter = gutterFor(pageCount);
    if (margins.inside < gutter - EPS) {
      add(
        'gutter-too-small',
        `The inside margin (gutter) is ${fmt(margins.inside)}; a ${pageCount}-page book needs at least ${fmt(gutter)}.`,
        RULES.gutter,
        SOURCES.margins,
      );
    }
  }

  const edge = outsideMarginFor({ bleed });
  const edgeChecks = [
    ['outside-margin-too-small', 'outside', margins.outside],
    ['top-margin-too-small', 'top', margins.top],
    ['bottom-margin-too-small', 'bottom', margins.bottom],
  ] as const;
  for (const [code, name, value] of edgeChecks) {
    if (value < edge - EPS) {
      add(
        code,
        `The ${name} margin is ${fmt(value)}; ${bleed ? 'with' : 'without'} bleed it must be at least ${fmt(edge)}.`,
        RULES.edges,
        SOURCES.margins,
      );
    }
  }

  if (spec.minFontSize !== undefined && spec.minFontSize < INTERIOR.minFontSizePt) {
    add(
      'font-too-small',
      `The smallest text is ${withUnit(spec.minFontSize, 'pt')}; KDP needs at least ${withUnit(INTERIOR.minFontSizePt, 'pt')}.`,
      RULES.font,
      SOURCES.submission,
    );
  }
  if (spec.minLineWidth !== undefined && spec.minLineWidth < INTERIOR.minLineWidthPt) {
    add(
      'line-too-thin',
      `The thinnest line is ${withUnit(spec.minLineWidth, 'pt')}; KDP needs at least ${withUnit(INTERIOR.minLineWidthPt, 'pt')}.`,
      RULES.line,
      SOURCES.submission,
    );
  }

  return { ok: issues.length === 0, issues };
}
