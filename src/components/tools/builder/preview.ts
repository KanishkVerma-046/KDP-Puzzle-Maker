import { computed, effect, signal, type ReadonlySignal } from '@preact/signals';
import { isAbort } from '@components/generator/errors';
import { planJobs, type BookJobPlan } from '@lib/book/jobs';
import { findTake, puzzleFingerprint, type FoundTake } from '@lib/book/replace';
import type { BookLayout, BookPage, BookSlot } from '@lib/book/layout';
import type { WordLists } from '@lib/book/sections';
import { BOOK_LIMITS } from '@lib/book/spec';
import { itemsForPages, itemsToRun, previewKeys, slotPuzzles, spreadCount, spreadOf, spreadPages } from '@lib/tools/book-preview';
import { createPuzzleClient, type PuzzleClient } from '@lib/workers/client';
import type { JobItem, PuzzleItem } from '@lib/workers/protocol';

/*
 * The builder's page-by-page preview (T24): which page is in view, spreads or single
 * pages, the margins overlay, and the puzzles for the pages on screen. Puzzles are made on
 * demand through the puzzle worker (createPuzzleClient) from the export's own job plan, so
 * each one is the export's: first the pages in view, then the next view (prefetched). They
 * are cached by key (@lib/tools/book-preview: the book seed and the item), so a change to
 * one section remakes only that section's puzzles. Logic lives in @lib/tools/book-preview.
 */

/** Room for every puzzle of the largest book, and some stale ones. */
const CACHE_LIMIT = BOOK_LIMITS.sections * BOOK_LIMITS.puzzlesPerSection + 200;

export interface PreviewOptions {
  layout: ReadonlySignal<BookLayout | null>;
  lists: ReadonlySignal<WordLists>;
  /** Default: the puzzle worker. Tests pass a fake that counts jobs. */
  createClient?: () => PuzzleClient;
}

export type BookPreview = ReturnType<typeof createBookPreview>;

export function createBookPreview({ layout, lists, createClient = () => createPuzzleClient() }: PreviewOptions) {
  /** The page in view; with spreads, its spread. */
  const page = signal(1);
  /** Two-page spreads (wide screens) or single pages (phones). */
  const wide = signal(false);
  const margins = signal(false);
  /** Bumped when the cache gains puzzles, so lookups run again. */
  const version = signal(0);
  /** Items the worker couldn't make (by key): shown as such, never retried for the same key. */
  const failed = signal<ReadonlySet<string>>(new Set());

  const cache = new Map<string, PuzzleItem>();
  let client: PuzzleClient | null = null;
  let running: { indices: Set<number>; controller: AbortController } | null = null;
  let stop: (() => void) | null = null;
  /** Jobs started (tests and the browser check count them). */
  let jobs = 0;
  let idleWaiters: (() => void)[] = [];
  const settleIdle = () => {
    if (running) return;
    const waiters = idleWaiters;
    idleWaiters = [];
    waiters.forEach((resolve) => resolve());
  };

  const pageCount = computed(() => layout.value?.pageCount ?? 0);
  const plan = computed<BookJobPlan | null>(() => (layout.value ? planJobs(layout.value, { wordLists: lists.value }) : null));
  const keys = computed(() => (plan.value ? previewKeys(plan.value) : []));

  const viewOf = (n: number): number[] => {
    const count = pageCount.value;
    if (count === 0) return [];
    if (!wide.value) return [Math.min(Math.max(n, 1), count)];
    return spreadPages(Math.min(spreadOf(n), spreadCount(count) - 1), count);
  };
  /** The pages on screen. */
  const shown = computed(() => viewOf(page.value));
  /** The view after this one: made next, so "Next" shows at once. */
  const upcoming = computed(() => {
    const last = shown.value.at(-1) ?? 0;
    return last < pageCount.value ? viewOf(last + 1) : [];
  });

  const pagesOf = (numbers: readonly number[]): BookPage[] => numbers.map((n) => layout.value?.pages[n - 1]).filter((p): p is BookPage => p !== undefined);

  /** The made puzzle for a slot, from the cache. */
  const puzzleFor = computed(() => {
    void version.value;
    const p = plan.value;
    return p ? slotPuzzles(p, keys.value, (key) => cache.get(key)) : () => undefined;
  });

  const remember = (key: string, item: PuzzleItem) => {
    cache.delete(key);
    cache.set(key, item);
    if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  };

  const isDone = (key: string) => cache.has(key) || failed.value.has(key);

  /** Runs the next job: puzzles for the pages in view first, then the next view's. */
  function pump(): void {
    const p = plan.value;
    if (!p) {
      settleIdle();
      return;
    }
    const k = keys.value;
    const visible = itemsToRun(p, k, itemsForPages(p, pagesOf(shown.value)), isDone);
    if (running) {
      // Let a job finish when nothing in view is missing, or when it makes something in view.
      if (visible.length === 0 || visible.some((i) => running!.indices.has(i))) return;
      running.controller.abort();
      running = null;
    }
    const indices = visible.length > 0 ? visible : itemsToRun(p, k, itemsForPages(p, pagesOf(upcoming.value)), isDone);
    if (indices.length === 0) {
      settleIdle();
      return;
    }
    run(p, k, indices);
  }

  function run(p: BookJobPlan, k: readonly string[], indices: number[]): void {
    client ??= createClient();
    const controller = new AbortController();
    const job = { indices: new Set(indices), controller };
    running = job;
    jobs++;
    const newlyFailed: string[] = [];
    client
      .run(
        { jobId: `preview-${jobs}`, bookSeed: p.bookSeed, items: indices.map((i) => p.items[i]!), onItemError: 'continue' },
        {
          signal: controller.signal,
          onItem: (item) => {
            remember(k[indices[item.index]!]!, item);
            version.value++;
          },
          onItemError: (error) => {
            const key = k[indices[error.index]!];
            if (key) newlyFailed.push(key);
            console.warn('[book preview] a puzzle couldn’t be made', { label: error.label, message: error.message });
          },
        },
      )
      .catch((error: unknown) => {
        if (!isAbort(error)) {
          console.error('[book preview] puzzles failed', error);
          // Mark the job's items as failed, so the view says so instead of waiting.
          for (const i of indices) if (!cache.has(k[i]!)) newlyFailed.push(k[i]!);
        }
      })
      .finally(() => {
        if (running !== job) return;
        running = null;
        if (newlyFailed.length > 0) failed.value = new Set([...failed.value, ...newlyFailed]);
        pump();
      });
  }

  /** A second worker for "New puzzle", so it never interrupts the pages' own jobs. */
  let replacer: PuzzleClient | null = null;
  const make = (bookSeed: number) => async (items: JobItem[]) => {
    replacer ??= createClient();
    jobs++;
    return (await replacer.run({ jobId: `replace-${jobs}`, bookSeed, items, onItemError: 'continue' })).filter((r): r is PuzzleItem => 'result' in r);
  };

  /** The highest take each puzzle was given this visit, so an undone one isn't dealt again. */
  const had = new Map<string, number>();

  /** Where the slot's puzzle sits in the job: its section, its place there as generated, and the made puzzle. */
  const itemAt = (slot: BookSlot) => {
    const p = plan.value;
    const current = puzzleFor.value(slot);
    const section = layout.value?.spec.sections[slot.section];
    if (!p || !current || !section) return null;
    const k = p.items.findIndex((item) => item.label === current.label);
    return k < 0 ? null : { plan: p, k, current, section, puzzle: k - p.sections[slot.section]!.first + 1 };
  };

  /** The next replacement for the slot's puzzle; null when it isn't made yet or nothing differs. */
  async function findReplacement(slot: BookSlot): Promise<(FoundTake & { section: string; puzzle: number }) | null> {
    const at = itemAt(slot);
    if (!at) return null;
    const id = `${at.section.id}|${at.puzzle}|${puzzleFingerprint(at.plan, at.k)}`;
    const found = await findTake(layout.value!.spec, at.plan, at.k, at.current, make(at.plan.bookSeed), had.get(id));
    if (!found) return null;
    had.set(id, found.take);
    // The lone job made the original without the earlier puzzles, so it may not have been
    // remade as a repeat: the order comes from the rating of the puzzle shown, the book's own.
    const { current } = at;
    const item = current.kind === 'sudoku' ? ({ ...found.item, replaces: current.replaces ?? current.result.rating } as PuzzleItem) : found.item;
    return { ...found, item, section: at.section.id, puzzle: at.puzzle };
  }

  /** After the book took a replacement: caches the puzzle already made, so the page shows it at once. */
  function adopt(item: PuzzleItem, take: number): void {
    const p = plan.value;
    const k = p?.items.findIndex((i) => i.label === item.label) ?? -1;
    if (k < 0 || p!.items[k]!.take !== take) return;
    remember(keys.value[k]!, item);
    version.value++;
  }

  const goTo = (n: number) => {
    const count = pageCount.value;
    if (count === 0) return;
    page.value = Math.min(Math.max(Math.round(n), 1), count);
  };

  /** The first page of the next or previous view. */
  const step = (delta: 1 | -1) => {
    const view = shown.value;
    if (delta === 1) goTo((view.at(-1) ?? 0) + 1);
    else goTo(viewOf((view[0] ?? 1) - 1)[0] ?? 1);
  };

  return {
    page,
    wide,
    margins,
    failed,
    version,
    pageCount,
    plan,
    shown,
    upcoming,
    puzzleFor,
    goTo,
    itemAt,
    findReplacement,
    /** The puzzle of that place was tried and couldn’t be made. */
    hasFailed: (slot: BookSlot) => {
      const at = plan.value?.sections[slot.section];
      return at !== undefined && failed.value.has(keys.value[at.first + slot.index]!);
    },
    adopt,
    next: () => step(1),
    previous: () => step(-1),
    first: () => goTo(1),
    last: () => goTo(pageCount.value),
    /** How many jobs the preview has started. */
    jobCount: () => jobs,
    /** Resolves once no job runs and nothing in view or next is left to make. */
    whenIdle: (): Promise<void> =>
      new Promise((resolve) => {
        idleWaiters.push(resolve);
        queueMicrotask(pump);
      }),
    /** Is this key's puzzle cached (tests)? */
    isCached: (key: string) => cache.has(key),
    keys,

    /** After hydration: start making the puzzles in view, and keep up with every change. */
    start(): void {
      if (stop) return;
      stop = effect(() => {
        // Runs again when the plan (any setting), the keys or the view change.
        void plan.value;
        void keys.value;
        void shown.value;
        void upcoming.value;
        queueMicrotask(pump);
      });
    },

    dispose(): void {
      stop?.();
      stop = null;
      running?.controller.abort();
      running = null;
      client?.dispose();
      client = null;
      replacer?.dispose();
      replacer = null;
    },
  };
}
