import {
  coverSize,
  formatDimensions,
  formatLength,
  getInkPaper,
  getTrim,
  inkPaperPhrase,
  marginsFor,
  roundForDisplay,
  spineTextAllowed,
  validateInterior,
  type InkPaperId,
  type InteriorIssue,
  type MarginProfile,
  type Margins,
  type PageLimits,
  type Size,
} from '@lib/kdp';
import { kdpCalculators } from '@config/nav';
import { coverSearch } from '@lib/tools/cover';
import { marginPageCount, type BookIssue, type BookLayout } from './layout';

/*
 * The preflight report: what the seller needs to upload the interior and order its cover,
 * from the laid-out book alone. Every number comes from the layout (pages, margins) or
 * from src/lib/kdp (spine, cover, limits, validation); nothing here is a KDP rule of its own.
 */

export interface PreflightReport {
  /** No blocking issue: the PDF can be made. */
  ok: boolean;
  trim: { id: string; label: string; width: number; height: number };
  paper: { id: InkPaperId; label: string };
  bleed: boolean;
  /** The PDF's page size, in inches: the trim, plus bleed when it's on. */
  pageSize: Size;
  pages: {
    /** The printed (even) page count. */
    total: number;
    /** Before KDP's rounding up to even. */
    beforeRounding: number;
    /** Pages the rounding added (0 or 1). */
    addedByRounding: number;
    /** Every blank page, the rounding's included. */
    blank: number;
    /** KDP's limits for the trim and paper; null when they can't be combined. */
    limits: PageLimits | null;
  };
  margins: Margins & {
    profile: MarginProfile;
    /** "KDP minimum" or "Recommended (KDP minimum plus room for trimming)". */
    profileName: string;
    /** KDP's own minimums for this page count, for comparison. */
    kdpMinimum: Margins;
  };
  /** Null while the page count can't be printed. */
  spine: { width: number; textAllowed: boolean; textMinPages: number; note: string } | null;
  /** The full-wrap cover (bleed included), in inches; null with `spine`. */
  cover: { width: number; height: number; bleed: number } | null;
  /** The cover calculator, opened for this book. */
  coverCalculator: { href: string; params: { trim: string; pages: number; paper: InkPaperId } } | null;
  /** validateInterior on the final page size and margins. */
  interior: { ok: boolean; issues: InteriorIssue[] };
  /** The layout's issues: errors block the PDF, notes are warnings. */
  issues: { blocking: BookIssue[]; warnings: BookIssue[] };
  /** What to do in KDP, in order. */
  checklist: string[];
}

const PROFILE_NAMES: Record<MarginProfile, string> = {
  minimum: 'KDP minimum',
  recommended: 'Recommended (KDP minimum plus room for trimming)',
};

const inches = (n: number) => formatLength(roundForDisplay(n, 3));

/** The preflight report of a laid-out book. */
export function preflightBook(layout: BookLayout): PreflightReport {
  const { spec, plan, pageCount, margins, pageSize } = layout;
  const trim = getTrim(spec.trim);
  const paper = getInkPaper(spec.paper);
  const blocking = layout.issues.filter((i) => i.severity === 'error');
  const warnings = layout.issues.filter((i) => i.severity !== 'error');
  const printable = plan.spineWidth !== null;
  const cover = printable ? coverSize({ trim, pageCount, paper: spec.paper }) : null;
  const spineText = spineTextAllowed(pageCount);
  // nav.ts keeps the spine and cover calculators first.
  const [, coverCalculator] = kdpCalculators;
  const calculator = cover && {
    href: `${coverCalculator!.href}${coverSearch({ trim: trim.id, pages: String(pageCount), paper: spec.paper, units: 'in' })}`,
    params: { trim: trim.id, pages: pageCount, paper: spec.paper },
  };
  const interior = validateInterior({ trim, pageCount, paper: spec.paper, bleed: spec.bleed, pageSize, margins });

  const checklist = [
    `Upload this PDF as it is, without resizing it, and set KDP’s bleed option to match it: ${spec.bleed ? 'bleed' : 'no bleed'}.`,
    `Choose the same trim size and paper in KDP: ${trim.label}, ${inkPaperPhrase(spec.paper)}.`,
    cover
      ? `Make the cover ${formatDimensions(roundForDisplay(cover.width, 3), roundForDisplay(cover.height, 3), 'in')} (bleed included, spine ${inches(cover.spineWidth)}), for ${pageCount} pages.`
      : 'Fix the page count before making the cover: its size depends on it.',
    'Check every page in KDP’s previewer before you publish.',
    'Order a printed proof and check it before you sell the book.',
  ];

  return {
    ok: blocking.length === 0,
    trim: { id: trim.id, label: trim.label, width: trim.width, height: trim.height },
    paper: { id: paper.id, label: paper.label },
    bleed: spec.bleed,
    pageSize,
    pages: {
      total: pageCount,
      beforeRounding: plan.pagesBeforeRounding,
      addedByRounding: pageCount - plan.pagesBeforeRounding,
      blank: plan.blankPages,
      limits: plan.limits,
    },
    margins: {
      ...margins,
      profile: spec.margins,
      profileName: PROFILE_NAMES[spec.margins],
      kdpMinimum: marginsFor({ pageCount: marginPageCount(pageCount), bleed: spec.bleed, profile: 'minimum' }),
    },
    spine: cover && { width: cover.spineWidth, textAllowed: spineText.allowed, textMinPages: spineText.minPages, note: spineText.note },
    cover: cover && { width: cover.width, height: cover.height, bleed: cover.bleed },
    coverCalculator: calculator,
    interior: { ok: interior.ok, issues: interior.issues },
    issues: { blocking, warnings },
    checklist,
  };
}
