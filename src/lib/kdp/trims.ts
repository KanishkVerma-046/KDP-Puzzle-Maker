import type { InkPaper, InkPaperId, PageLimits, TrimSize } from './data';
import { INK_PAPERS, PAPERBACK_TRIMS } from './data';
import { withUnit } from './units';

export function getTrim(id: string): TrimSize {
  const trim = PAPERBACK_TRIMS.trims.find((t) => t.id === id);
  if (!trim) {
    throw new Error(
      `Unknown trim size "${id}". Known trims: ${PAPERBACK_TRIMS.trims.map((t) => t.id).join(', ')}.`,
    );
  }
  return trim;
}

export function getInkPaper(id: InkPaperId): InkPaper {
  const type = INK_PAPERS.types.find((p) => p.id === id);
  if (!type) {
    throw new Error(
      `Unknown ink and paper type "${String(id)}". Known types: ${INK_PAPERS.types.map((p) => p.id).join(', ')}.`,
    );
  }
  return type;
}

/** KDP's page limits for this trim and ink/paper, or null if KDP doesn't offer it. */
export function pageLimitsFor(trim: TrimSize, paper: InkPaperId): PageLimits | null {
  getInkPaper(paper);
  return trim.pageLimits[paper];
}

/**
 * The page counts KDP prints for a trim with any ink and paper it offers: the lowest
 * minimum and the highest maximum. For tools that don't ask for the paper (margins).
 */
export function pageRangeFor(trim: TrimSize): PageLimits {
  const limits = Object.values(trim.pageLimits).filter((l) => l !== null);
  return { min: Math.min(...limits.map((l) => l.min)), max: Math.max(...limits.map((l) => l.max)) };
}

/** Lower-cased ink/paper label for use mid-sentence ("black ink, white paper"). */
export function inkPaperPhrase(paper: InkPaperId): string {
  const { label } = getInkPaper(paper);
  return label.charAt(0).toLowerCase() + label.slice(1);
}

export function assertWholePageCount(pageCount: number, what = 'Page count'): void {
  if (!Number.isInteger(pageCount)) throw new Error(`${what} must be a whole number, got ${pageCount}.`);
}

/**
 * Rounds the page count up to even, as KDP does, and checks it against the trim and
 * ink/paper limits. Throws with the limits in the message when the book can't be printed.
 */
export function normalizePageCount(
  pageCount: number,
  trim: TrimSize,
  paper: InkPaperId,
): { pageCount: number; addedBlankPages: number } {
  assertWholePageCount(pageCount);
  const limits = pageLimitsFor(trim, paper);
  if (!limits) throw new Error(`${trim.label} is not available with ${inkPaperPhrase(paper)}.`);
  const even = pageCount % 2 === 0 ? pageCount : pageCount + 1;
  const context = `for ${trim.label} with ${inkPaperPhrase(paper)} (KDP allows ${withUnit(`${limits.min}–${limits.max}`, 'pages')})`;
  if (pageCount < limits.min) {
    throw new Error(`Page count ${pageCount} is below the minimum of ${limits.min} ${context}.`);
  }
  if (even > limits.max) {
    throw new Error(`Page count ${pageCount} is above the maximum of ${limits.max} ${context}.`);
  }
  return { pageCount: even, addedBlankPages: even - pageCount };
}
