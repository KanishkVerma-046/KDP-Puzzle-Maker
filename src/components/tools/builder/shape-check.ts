import { batch, signal, type ReadonlySignal } from '@preact/signals';
import { planJobs } from '@lib/book/jobs';
import type { BookIssue, BookLayout } from '@lib/book/layout';
import type { WordLists } from '@lib/book/sections';
import { shapeChecks, shapeIssues, type ShapeCheck, type ShapeOutcome } from '@lib/book/shape-fit';
import { previewKeys } from '@lib/tools/book-preview';
import { createPuzzleClient, type PuzzleClient } from '@lib/workers/client';

/*
 * Makes a book's shaped word searches in the puzzle worker after each change (R18), so words
 * that find no room show at their field before the export, not during it. Each puzzle is the
 * export's own item, made once and remembered. Square books make nothing here.
 */

export interface ShapeCheckOptions {
  lists: ReadonlySignal<WordLists>;
  /** A check finished: the issues and `checking` are up to date. */
  onDone?: () => void;
  /** Default: the puzzle worker. */
  createClient?: () => PuzzleClient;
}

export function createShapeCheck({ lists, onDone, createClient = createPuzzleClient }: ShapeCheckOptions) {
  const issues = signal<BookIssue[]>([]);
  const checking = signal(false);
  const cache = new Map<string, ShapeOutcome>();
  let client: PuzzleClient | null = null;
  let running: { keys: Set<string>; controller: AbortController } | null = null;
  let jobs = 0;
  let waiters: (() => void)[] = [];
  let current: { layout: BookLayout; checks: ShapeCheck[]; keys: string[] } | null = null;

  const publish = () => {
    if (current) issues.value = shapeIssues(current.layout.spec, current.checks, current.keys.map((k) => cache.get(k)));
  };

  const settle = () => {
    checking.value = false;
    const done = waiters;
    waiters = [];
    for (const resolve of done) resolve();
    onDone?.();
  };

  function run(bookSeed: number, todo: Map<string, ShapeCheck['item']>): void {
    client ??= createClient();
    const keys = [...todo.keys()];
    const job = { keys: new Set(keys), controller: new AbortController() };
    running = job;
    const keep = (index: number, outcome: ShapeOutcome) => cache.set(keys[index]!, outcome);
    client
      .run(
        { jobId: `shapes-${++jobs}`, bookSeed, items: [...todo.values()], onItemError: 'continue' },
        {
          signal: job.controller.signal,
          onItem: (item) => item.kind === 'wordsearch' && keep(item.index, { placed: item.result.placements.length }),
          onItemError: (error) => keep(error.index, { failed: error.message }),
        },
      )
      .catch((error: unknown) => {
        // The export reports the same trouble itself; nothing is marked here.
        if (!job.controller.signal.aborted) console.warn('[book] the shaped puzzles couldn’t be checked:', error);
      })
      .finally(() => {
        if (running !== job) return;
        running = null;
        batch(publish);
        settle();
      });
  }

  /** Checks the laid-out book: what is known shows at once, the rest once made. */
  function update(layout: BookLayout): void {
    const shaped = layout.spec.sections.some((s) => s.type === 'wordsearch' && s.shape);
    const plan = shaped ? planJobs(layout, { wordLists: lists.peek() }) : null;
    const checks = plan ? shapeChecks(layout, plan) : [];
    const all = plan ? previewKeys(plan) : [];
    const keys = checks.map((c) => all[plan!.sections[c.section]!.first + c.index]!);
    current = { layout, checks, keys };
    publish();

    const todo = new Map(checks.flatMap((c, i) => (cache.has(keys[i]!) ? [] : [[keys[i]!, c.item] as const])));
    // A job under way that makes everything still missing carries on.
    if (running && [...todo.keys()].every((k) => running!.keys.has(k)) && todo.size > 0) return;
    running?.controller.abort();
    running = null;
    if (todo.size === 0) return settle();
    checking.value = true;
    run(layout.spec.seed, todo);
  }

  /** Resolves once nothing is being checked. */
  const whenDone = (): Promise<void> => (checking.peek() ? new Promise((resolve) => waiters.push(resolve)) : Promise.resolve());

  return { issues: issues as ReadonlySignal<BookIssue[]>, checking: checking as ReadonlySignal<boolean>, update, whenDone };
}
