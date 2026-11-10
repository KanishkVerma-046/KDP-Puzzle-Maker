import { bookOrder, type BookJobPlan } from '@lib/book/jobs';
import type { BookLayout, BookPage, BookSlot } from '@lib/book/layout';
import { typeName } from '@lib/book/spec';
import type { JobItem, PuzzleItem } from '@lib/workers/protocol';

/*
 * The book builder's page-by-page preview (T24), as plain logic: spreads (page 1 alone on
 * the right, then 2–3, 4–5, …), what each page is called, where the jump buttons go, and
 * which puzzles a set of pages needs. Puzzles come from the export's own job plan
 * (planJobs: the same labels, options and book seed, so the same seeds), cached by a key
 * that changes only when that puzzle would change. Rules in docs/book.md ("Preview").
 */

// Spreads

/** How many spreads a book has: page 1 alone, then pairs; an even last page stands alone on the left. */
export const spreadCount = (pageCount: number): number => Math.floor(pageCount / 2) + 1;

/** The spread a page is on: page 1 → 0, pages 2 and 3 → 1, 4 and 5 → 2, … */
export const spreadOf = (page: number): number => Math.floor(page / 2);

/** The pages of a spread, left to right: [1], [2, 3], …, and [n] for an even last page n. */
export function spreadPages(spread: number, pageCount: number): number[] {
  if (spread <= 0) return [1];
  return [2 * spread, 2 * spread + 1].filter((n) => n <= pageCount);
}

/** Page 1 and odd pages are right-hand pages; a spread's lone page keeps its own side. */
export const pageSide = (page: number): 'left' | 'right' => (page % 2 === 1 ? 'right' : 'left');

// Names

export type PageMapKind = 'front' | 'puzzle' | 'solutions' | 'blank';

/** The page map's four kinds: front matter, puzzles, solutions, blank (notes pages are blank pages too). */
export function pageMapKind(page: Pick<BookPage, 'kind'>): PageMapKind {
  switch (page.kind) {
    case 'puzzles':
      return 'puzzle';
    case 'solutions':
      return 'solutions';
    case 'blank':
      return 'blank';
    default:
      return 'front';
  }
}

export const PAGE_MAP_NAMES: Record<PageMapKind, string> = { front: 'Front matter', puzzle: 'Puzzles', solutions: 'Solutions', blank: 'Blank' };

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Puzzle 3", "Puzzle 3 and Puzzle 4", "Puzzle 3 to Puzzle 6". */
function slotRange(slots: readonly BookSlot[]): string {
  if (slots.length === 0) return '';
  if (slots.length === 1) return slots[0]!.label;
  if (slots.length === 2) return `${slots[0]!.label} and ${slots[1]!.label}`;
  return `${slots[0]!.label} to ${slots.at(-1)!.label}`;
}

/** What a page is, in words: "Title page", "Puzzle 1 (Word search)", "Solutions: Puzzle 1 to Puzzle 6", "Blank page". */
export function pageTitle(layout: BookLayout, page: BookPage): string {
  switch (page.kind) {
    case 'title':
      return 'Title page';
    case 'copyright':
      return 'Copyright page';
    case 'belongs-to':
      return 'This book belongs to';
    case 'how-to-play':
      return `How to play (${capital(typeName(page.type!))})`;
    case 'puzzles':
      return `${slotRange(page.slots)} (${capital(typeName(page.type!))})`;
    case 'solutions':
      return `Solutions: ${slotRange(page.slots)}`;
    case 'blank':
      return layout.spec.blankPageStyle === 'notes' ? 'Notes page (blank)' : 'Blank page';
  }
}

/** The live region's words for a page: "Page 7 of 120: Puzzle 1 (Word search)". */
export const pageAnnouncement = (layout: BookLayout, page: BookPage): string => `Page ${page.number} of ${layout.pageCount}: ${pageTitle(layout, page)}`;

export interface JumpTarget {
  id: string;
  label: string;
  page: number;
}

/** The jump buttons: the title page, each section's first page, the first solutions page. */
export function jumpTargets(layout: BookLayout): JumpTarget[] {
  const targets: JumpTarget[] = [];
  const title = layout.pages.find((p) => p.kind === 'title');
  if (title) targets.push({ id: 'title', label: 'Title page', page: title.number });
  layout.spec.sections.forEach((section, s) => {
    const first = layout.pages.find((p) => p.kind === 'puzzles' && p.section === s);
    if (first) targets.push({ id: `section-${section.id}`, label: `Section ${s + 1}: ${section.title || capital(typeName(section.type))}`, page: first.number });
  });
  const solutions = layout.pages.find((p) => p.kind === 'solutions');
  if (solutions) targets.push({ id: 'solutions', label: 'Solutions', page: solutions.number });
  return targets;
}

// Puzzles

/** A 4 × 4 or 6 × 6 sudoku item: the job remakes one that repeats an earlier one of its size (run-job). */
const smallSudokuSize = (item: JobItem): 4 | 6 | null => (item.kind === 'sudoku' && (item.options.size === 4 || item.options.size === 6) ? item.options.size : null);

/** cyrb53: a 53-bit string hash, for the small-sudoku chains. */
function hash(text: string, seed = 0): number {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

/**
 * One cache key per job item: the book seed and the item (label and options), so changing
 * a section's settings or variant changes only that section's keys. A 4 × 4 or 6 × 6 sudoku
 * also depends on every earlier sudoku of its size in the job (the job remakes repeats), so
 * its key carries a hash of theirs: such a section's keys change when an earlier one does.
 */
export function previewKeys(plan: Pick<BookJobPlan, 'bookSeed' | 'items'>): string[] {
  const chains: Record<4 | 6, string> = { 4: '', 6: '' };
  return plan.items.map((item) => {
    const own = JSON.stringify([plan.bookSeed, item]);
    const size = smallSudokuSize(item);
    if (size === null) return own;
    const key = `${own}|after:${chains[size]}`;
    chains[size] = String(hash(key));
    return key;
  });
}

/** The job item that fills a slot when its section keeps generation order. */
const itemIndex = (plan: Pick<BookJobPlan, 'sections'>, slot: Pick<BookSlot, 'section' | 'index'>) => plan.sections[slot.section]!.first + slot.index;

/**
 * The job items the pages need, in job order. An easiest-first section is sorted by its
 * puzzles' ratings, so any of its slots needs the whole section.
 */
export function itemsForPages(plan: Pick<BookJobPlan, 'sections'>, pages: readonly Pick<BookPage, 'slots'>[]): number[] {
  const needed = new Set<number>();
  for (const page of pages) {
    for (const slot of page.slots) {
      const section = plan.sections[slot.section];
      if (!section) continue;
      if (section.order === 'easiest-first') for (let i = 0; i < section.count; i++) needed.add(section.first + i);
      else needed.add(itemIndex(plan, slot));
    }
  }
  return [...needed].sort((a, b) => a - b);
}

/**
 * What to run for the needed items: those not cached (nor failed), in job order. A small
 * sudoku brings every earlier one of its size into the job, cached or not, so the job's
 * repeat check sees what the export's would and makes the same puzzle.
 */
export function itemsToRun(plan: Pick<BookJobPlan, 'items'>, keys: readonly string[], needed: readonly number[], done: (key: string) => boolean): number[] {
  const run = new Set<number>();
  for (const k of needed) {
    if (done(keys[k]!)) continue;
    run.add(k);
    const size = smallSudokuSize(plan.items[k]!);
    if (size === null) continue;
    for (let j = 0; j < k; j++) if (smallSudokuSize(plan.items[j]!) === size) run.add(j);
  }
  return [...run].sort((a, b) => a - b);
}

/** The made puzzle for each slot, from the cache: undefined until it (or, easiest first, its whole section) is made. */
export function slotPuzzles(plan: Pick<BookJobPlan, 'sections'>, keys: readonly string[], cached: (key: string) => PuzzleItem | undefined): (slot: BookSlot) => PuzzleItem | undefined {
  const sorted = new Map<number, number[] | null>();
  const sectionOrder = (s: number): number[] | null => {
    if (sorted.has(s)) return sorted.get(s)!;
    const section = plan.sections[s]!;
    const items: PuzzleItem[] = [];
    for (let i = 0; i < section.count; i++) {
      const item = cached(keys[section.first + i]!);
      if (!item) {
        sorted.set(s, null);
        return null;
      }
      items[section.first + i] = item;
    }
    const order = bookOrder({ sections: [section] }, items)[0]!;
    sorted.set(s, order);
    return order;
  };
  return (slot) => {
    const section = plan.sections[slot.section];
    if (!section) return undefined;
    if (section.order !== 'easiest-first') return cached(keys[itemIndex(plan, slot)]!);
    const order = sectionOrder(slot.section);
    return order ? cached(keys[order[slot.index]!]!) : undefined;
  };
}

// Margins

export interface GuideRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MarginGuides {
  /** The trimmed page (the whole page without bleed; inside the bleed with it). */
  trim: GuideRect;
  /** The content box: everything is drawn inside it. */
  content: GuideRect;
  /** The inside margin, from the trim's inside edge to the content box. */
  gutter: GuideRect;
  /** The page-number band at the foot of the content box, when the book has page numbers. */
  band: GuideRect | null;
}

/** A PDF box (points, y up) in SVG coordinates (y down) on a page `height` tall. */
const flip = (box: { x: number; y: number; width: number; height: number }, height: number): GuideRect => ({ x: box.x, y: height - box.y - box.height, width: box.width, height: box.height });

/**
 * The "Show margins" overlay for a page, in SVG points: the trim, the content box with the
 * gutter on the inside edge (left on right-hand pages, right on left-hand ones) and the
 * page-number band. Bleed adds `INTERIOR.bleed` on the top, bottom and outside edge.
 */
export function marginGuides(page: Pick<BookPage, 'side' | 'content' | 'body'>, size: { width: number; height: number }, bleedPt: number): MarginGuides {
  const trimWidth = size.width - bleedPt;
  const trim: GuideRect = { x: page.side === 'right' ? 0 : bleedPt, y: bleedPt, width: trimWidth, height: size.height - 2 * bleedPt };
  const content = flip(page.content, size.height);
  const gutter: GuideRect =
    page.side === 'right'
      ? { x: trim.x, y: trim.y, width: content.x - trim.x, height: trim.height }
      : { x: content.x + content.width, y: trim.y, width: trim.x + trim.width - (content.x + content.width), height: trim.height };
  const bandHeight = page.body.y - page.content.y;
  const band = bandHeight > 1e-6 ? flip({ x: page.content.x, y: page.content.y, width: page.content.width, height: bandHeight }, size.height) : null;
  return { trim, content, gutter, band };
}
