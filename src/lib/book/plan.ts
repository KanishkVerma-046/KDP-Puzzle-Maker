import {
  BLANK_PAGES,
  normalizePageCount,
  pageLimitsFor,
  spineWidth,
  type InkPaperId,
  type PageLimits,
  type TrimSize,
} from '@lib/kdp';
import type { PuzzleKind } from '@lib/workers/protocol';

/*
 * Book page plan: which page every part of a puzzle book lands on, from the sections and
 * front matter alone. Pure, no DOM. The page count planner shows it, and the book
 * builder's pagination (T14) builds on it, so a plan's page counts are the ones the
 * builder's PDF has. The order and rules are documented in docs/book.md.
 */

export const PUZZLES_PER_PAGE = [1, 2, 4] as const;
/**
 * The longest book the page count planner and the book builder take, in one place. Not KDP
 * rules (KDP's page limits catch a book that's too long): six sections is already an
 * unusual mix, and 500 puzzles keeps one section's generation time reasonable.
 */
export const BOOK_PLAN_LIMITS = { sections: 6, puzzlesPerSection: 500 } as const;
/** KDP's limits on blank pages in a row (src/lib/kdp). */
export const BLANK_PAGES_NOTE =
  `KDP allows up to ${BLANK_PAGES.maxInRow} blank pages in a row at the start or in the middle of a book, and up to ${BLANK_PAGES.maxAtEnd} at the end.`;
export type PuzzlesPerPage = (typeof PUZZLES_PER_PAGE)[number];
/** Solutions per page, inclusive (1 to 3 for large-print answers at full size). */
export const SOLUTIONS_PER_PAGE = { min: 1, max: 9 } as const;

export interface PlanSection {
  type: PuzzleKind;
  /** Number of puzzles. */
  count: number;
  perPage: PuzzlesPerPage;
  solutionsPerPage: number;
}

export interface FrontMatter {
  title: boolean;
  copyright: boolean;
  /** A "This book belongs to" page. */
  belongsTo: boolean;
  /** One how-to-play page per puzzle type used. */
  howToPlay: boolean;
}

export interface BookPlanInput {
  /** Puzzle sections in book order; their solutions follow in the same order. */
  sections: readonly PlanSection[];
  frontMatter: FrontMatter;
  /** Each puzzle section, and the solutions, start on a right-hand (odd) page. */
  startOnRight: boolean;
  /** A solutions section after the puzzles. Default true. */
  solutions?: boolean;
  /** A title page before each puzzle section. Default false. */
  dividers?: boolean;
  trim: TrimSize;
  paper: InkPaperId;
}

interface PageRange {
  firstPage: number;
  lastPage: number;
  pages: number;
}

export type PlanBlock = PageRange &
  (
    | { kind: 'title' | 'copyright' | 'belongs-to' }
    | { kind: 'how-to-play'; type: PuzzleKind }
    | { kind: 'divider'; type: PuzzleKind; section: number }
    | {
        kind: 'puzzles' | 'solutions';
        type: PuzzleKind;
        /** Index into the input sections. */
        section: number;
        items: number;
        perPage: number;
        /** Items on the last page (equal to perPage when it is full). */
        lastPageItems: number;
      }
    | { kind: 'blank'; reason: 'start-on-right'; before: 'puzzles' | 'solutions'; section: number }
    | { kind: 'blank'; reason: 'even-page-count' }
  );

export type PlanIssueCode = 'page-count-too-low' | 'page-count-too-high' | 'ink-paper-unavailable';

export interface PlanIssue {
  code: PlanIssueCode;
  /** From normalizePageCount, with the limits in it. */
  message: string;
}

export interface BookPlan {
  blocks: PlanBlock[];
  /** Pages before KDP's rounding up to even (start-on-right blanks included). */
  pagesBeforeRounding: number;
  /** The printed page count: even. */
  totalPages: number;
  /** Every blank page: start-on-right blanks and the even-count blank. */
  blankPages: number;
  /** Spine width in inches for the paper; null while the page count can't be printed. */
  spineWidth: number | null;
  /** KDP's page limits for the trim and paper; null when they can't be combined. */
  limits: PageLimits | null;
  issues: PlanIssue[];
}

function checkSection(section: PlanSection, index: number): void {
  const name = `Section ${index + 1}`;
  if (!Number.isInteger(section.count) || section.count < 1) {
    throw new Error(`${name}: the puzzle count must be a whole number from 1, got ${section.count}.`);
  }
  if (!PUZZLES_PER_PAGE.includes(section.perPage)) {
    throw new Error(`${name}: puzzles per page must be 1, 2 or 4, got ${section.perPage}.`);
  }
  const { min, max } = SOLUTIONS_PER_PAGE;
  const s = section.solutionsPerPage;
  if (!Number.isInteger(s) || s < min || s > max) {
    throw new Error(`${name}: solutions per page must be a whole number from ${min} to ${max}, got ${s}.`);
  }
}

/** Lays out the book page by page. Throws on impossible input; KDP limit problems come back as issues. */
export function planBook({ sections, frontMatter, startOnRight, solutions = true, dividers = false, trim, paper }: BookPlanInput): BookPlan {
  if (sections.length === 0) throw new Error('A book needs at least one puzzle section.');
  sections.forEach(checkSection);

  const blocks: PlanBlock[] = [];
  let next = 1;
  const range = (pages: number): PageRange => {
    const block = { firstPage: next, lastPage: next + pages - 1, pages };
    next += pages;
    return block;
  };
  const items = (count: number, perPage: number) => {
    const pages = Math.ceil(count / perPage);
    return { items: count, perPage, pages, lastPageItems: count - (pages - 1) * perPage };
  };
  /** A blank page when the next page would be a left-hand (even) page. */
  const toRightHand = (before: 'puzzles' | 'solutions', section: number) => {
    if (startOnRight && next % 2 === 0) blocks.push({ kind: 'blank', reason: 'start-on-right', before, section, ...range(1) });
  };

  if (frontMatter.title) blocks.push({ kind: 'title', ...range(1) });
  if (frontMatter.copyright) blocks.push({ kind: 'copyright', ...range(1) });
  if (frontMatter.belongsTo) blocks.push({ kind: 'belongs-to', ...range(1) });
  if (frontMatter.howToPlay) {
    for (const type of new Set(sections.map((s) => s.type))) blocks.push({ kind: 'how-to-play', type, ...range(1) });
  }

  sections.forEach((s, section) => {
    toRightHand('puzzles', section);
    // The section starts at its title page; the puzzles follow on its back, so no blank is added.
    if (dividers) blocks.push({ kind: 'divider', type: s.type, section, ...range(1) });
    const fill = items(s.count, s.perPage);
    blocks.push({ kind: 'puzzles', type: s.type, section, ...fill, ...range(fill.pages) });
  });
  if (solutions) sections.forEach((s, section) => {
    if (section === 0) toRightHand('solutions', 0);
    const fill = items(s.count, s.solutionsPerPage);
    blocks.push({ kind: 'solutions', type: s.type, section, ...fill, ...range(fill.pages) });
  });

  const pagesBeforeRounding = next - 1;
  if (pagesBeforeRounding % 2 === 1) blocks.push({ kind: 'blank', reason: 'even-page-count', ...range(1) });
  const totalPages = next - 1;

  const limits = pageLimitsFor(trim, paper);
  const issues: PlanIssue[] = [];
  try {
    normalizePageCount(pagesBeforeRounding, trim, paper);
  } catch (error) {
    const code: PlanIssueCode = !limits
      ? 'ink-paper-unavailable'
      : pagesBeforeRounding < limits.min
        ? 'page-count-too-low'
        : 'page-count-too-high';
    issues.push({ code, message: (error as Error).message });
  }

  return {
    blocks,
    pagesBeforeRounding,
    totalPages,
    blankPages: blocks.filter((b) => b.kind === 'blank').reduce((n, b) => n + b.pages, 0),
    spineWidth: issues.length === 0 ? spineWidth(totalPages, paper) : null,
    limits,
    issues,
  };
}

