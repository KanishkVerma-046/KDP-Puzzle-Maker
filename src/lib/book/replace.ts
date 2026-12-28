/*
 * "New puzzle" on one puzzle (R11): the choice is stored on its section as
 * `replaced: [{ puzzle, of, takes }]`, and the job item gets `take`, which runJob makes
 * after the original, so no other puzzle changes (docs/book.md "Replacing one puzzle").
 * `of` is a fingerprint of the puzzle that was replaced: an entry applies only while the
 * book still makes that same puzzle, so stale entries do nothing.
 */
import { FOUR_BY_FOUR_GRID_COUNT } from '@lib/puzzles/sudoku/bands';
import type { JobItem, PuzzleItem } from '@lib/workers/protocol';
import { hash53 } from './hash';
import type { BookJobPlan } from './jobs';
import type { BookSpec, ReplacedPuzzle, SectionSpec } from './spec';

/** The most entries a section keeps, and the most steps each can be undone. */
export const REPLACED_LIMITS = { entries: 1000, takes: 50 } as const;
/** How many seeds "New puzzle" tries before it gives up (a 4 × 4 also walks its deck). */
const TRIES = 60;

/** A 4 × 4 or 6 × 6 sudoku item: the job remakes one that repeats an earlier one of its size (run-job). */
export const smallSudokuSize = (item: JobItem): 4 | 6 | null => (item.kind === 'sudoku' && (item.options.size === 4 || item.options.size === 6) ? item.options.size : null);

/** The item as planned without any replacement. */
export function originalItem(item: JobItem): JobItem {
  if (item.take === undefined) return item;
  const { take: _, ...original } = item;
  return original as JobItem;
}

/**
 * What makes item `k` the puzzle it is: the book seed and the item (label and options),
 * nothing from other items, so nothing done to another section can drop a replacement.
 */
export function puzzleFingerprint({ bookSeed, items }: { bookSeed: number; items: readonly JobItem[] }, k: number): string {
  return hash53(JSON.stringify([bookSeed, originalItem(items[k]!)])).toString(36);
}

/**
 * The deck place a 4 × 4 take prints the answer of: take 1 the last grid, then down. The
 * section's own puzzles are dealt from the start, so places below its count are theirs.
 */
export const deckPlace = (take: number): number => FOUR_BY_FOUR_GRID_COUNT - 1 - ((take - 1) % FOUR_BY_FOUR_GRID_COUNT);

/** The items with `take` set on each one a section's entry still applies to. */
export function withReplacements(spec: BookSpec, bookSeed: number, items: readonly JobItem[]): JobItem[] {
  const next = [...items];
  let first = 0;
  for (const section of spec.sections) {
    for (const { puzzle, of, takes } of section.replaced ?? []) {
      const k = first + puzzle - 1;
      if (puzzle > section.count || of !== puzzleFingerprint({ bookSeed, items }, k)) continue;
      const take = takes.at(-1)!;
      // A 4 × 4 section raised as far as the replacement's grid: an added puzzle has that answer now.
      if (smallSudokuSize(items[k]!) === 4 && deckPlace(take) < section.count) continue;
      next[k] = { ...items[k]!, take };
    }
    first += section.count;
  }
  return next;
}

/** The entry for puzzle number `puzzle` made as `of`, if any. */
export const replacedEntry = (section: SectionSpec, puzzle: number, of: string): ReplacedPuzzle | undefined =>
  section.replaced?.find((e) => e.puzzle === puzzle && e.of === of);

function withEntries(section: SectionSpec, entries: ReplacedPuzzle[]): SectionSpec {
  const { replaced: _, ...rest } = section;
  return (entries.length > 0 ? { ...rest, replaced: entries.slice(-REPLACED_LIMITS.entries) } : rest) as SectionSpec;
}

/** The section with one more replacement of a puzzle. */
export function pushTake(section: SectionSpec, puzzle: number, of: string, take: number): SectionSpec {
  const old = replacedEntry(section, puzzle, of);
  const takes = [...(old?.takes ?? []), take].slice(-REPLACED_LIMITS.takes);
  return withEntries(section, [...(section.replaced ?? []).filter((e) => e !== old), { puzzle, of, takes }]);
}

/** The section with that puzzle's last replacement taken back; unchanged when there is none. */
export function popTake(section: SectionSpec, puzzle: number, of: string): SectionSpec {
  const old = replacedEntry(section, puzzle, of);
  if (!old) return section;
  const takes = old.takes.slice(0, -1);
  return withEntries(section, (section.replaced ?? []).flatMap((e) => (e !== old ? [e] : takes.length > 0 ? [{ puzzle, of, takes }] : [])));
}

/** What shows on the page: two puzzles that share it look the same there. */
function shown(item: PuzzleItem): { puzzle: string; answer: string } {
  if (item.kind === 'sudoku') return { puzzle: item.result.puzzle.join(''), answer: item.result.solution.join('') };
  if (item.kind === 'fillin') return { puzzle: item.result.entries.map((e) => e.number).sort().join(), answer: item.result.rows.join() };
  if (item.kind === 'crossword') return { puzzle: item.result.rows.join(), answer: item.result.rows.join() };
  if (item.kind === 'scramble') return { puzzle: item.result.entries.map((e) => e.scrambled).join(), answer: item.result.entries.map((e) => e.word).join() };
  const key = JSON.stringify(item.kind === 'wordsearch' ? item.result.grid : item.result.cells);
  return { puzzle: key, answer: key };
}

/** Makes job items (the puzzle worker); resolves with their results in order. */
export type MakeItems = (items: JobItem[]) => Promise<readonly PuzzleItem[]>;

export interface FoundTake {
  take: number;
  of: string;
  item: PuzzleItem;
}

/**
 * The next replacement for item `k`, now showing `current`: the first seed whose puzzle and
 * answer both differ from it. A 4 × 4 or 6 × 6 one must also differ from every original of
 * its size and every replacement made of one (so no undo can leave two alike). Its answer
 * is never one its own section has: nor, on 4 × 4, a grid any stored replacement of the
 * section holds, applied or lapsed, so none can come back alike. Another section's answer
 * is used only when no other is left. Seeds up to `after` are passed over (ones the visitor
 * has already had). Null when no seed does: a full 4 × 4 section.
 */
export async function findTake(spec: BookSpec, plan: Pick<BookJobPlan, 'bookSeed' | 'items'>, k: number, current: PuzzleItem, make: MakeItems, after = 0): Promise<FoundTake | null> {
  const item = originalItem(plan.items[k]!);
  const of = puzzleFingerprint(plan, k);
  const size = smallSudokuSize(item);
  const takes: number[][] = plan.items.map(() => []);
  const owner: number[] = [];
  let first = 0;
  let mine = 0;
  spec.sections.forEach((section, index) => {
    for (const e of section.replaced ?? []) {
      const i = first + e.puzzle - 1;
      if (e.puzzle <= section.count && e.of === puzzleFingerprint(plan, i)) takes[i] = e.takes;
    }
    if (k >= first && k < first + section.count) mine = index;
    for (let i = 0; i < section.count; i++) owner[first + i] = index;
    first += section.count;
  });
  const section = spec.sections[mine]!;
  /** 4 × 4: the deck places stored replacements of this section hold, lapsed ones too. */
  const held = new Set(size === 4 ? (section.replaced ?? []).flatMap((e) => e.takes.map(deckPlace)) : []);

  const puzzles = new Set<string>();
  const answers = new Set<string>();
  const ownAnswers = new Set<string>();
  if (size !== null) {
    const same = plan.items.flatMap((other, i) => (smallSudokuSize(other) === size ? [i] : []));
    const jobs = [same.map((i) => originalItem(plan.items[i]!))];
    for (let round = 0; same.some((i) => takes[i]!.length > round); round++) {
      jobs.push(same.filter((i) => takes[i]!.length > round).map((i) => ({ ...originalItem(plan.items[i]!), take: takes[i]![round]! })));
    }
    const at = new Map(plan.items.map((other, i) => [other.label, i]));
    for (const job of jobs) {
      for (const made of await make(job)) {
        puzzles.add(shown(made).puzzle);
        answers.add(shown(made).answer);
        if (owner[at.get(made.label)!] === mine) ownAnswers.add(shown(made).answer);
      }
    }
    if (size === 4 && ownAnswers.size >= FOUR_BY_FOUR_GRID_COUNT) return null;
  }

  const now = shown(current);
  const start = Math.max(after, 0, ...takes[k]!) + 1;
  // A 4 × 4 take is a place in the deck, so all of them may have to be passed.
  const tries = size === 4 ? FOUR_BY_FOUR_GRID_COUNT + TRIES : TRIES;
  let elsewhere: FoundTake | null = null;
  for (let take = start; take < start + tries; take++) {
    if (size === 4 && (held.has(deckPlace(take)) || deckPlace(take) < section.count)) continue;
    const [made] = await make([{ ...item, take }]);
    if (!made) continue;
    const next = shown(made);
    if (next.puzzle === now.puzzle || next.answer === now.answer || puzzles.has(next.puzzle) || ownAnswers.has(next.answer)) continue;
    if (!answers.has(next.answer)) return { take, of, item: made };
    elsewhere ??= { take, of, item: made };
  }
  return elsewhere;
}
