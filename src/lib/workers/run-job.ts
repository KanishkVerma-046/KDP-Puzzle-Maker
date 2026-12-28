/**
 * The one function that turns a job into puzzles. No Worker or DOM APIs: it runs in the
 * worker, in the main-thread fallback and in Vitest alike.
 */
import {
  deriveSeed,
  generateCrossword,
  generateFillin,
  generateMaze,
  generateNonogram,
  generateScramble,
  generateSudoku,
  generateWordSearch,
  seedToUint32,
  verifyCrossword,
  verifyFillin,
  verifyMaze,
  verifyNonogram,
  verifyScramble,
  WordSearchFillError,
  WordSearchFitError,
  type CrosswordResult,
  type FillinResult,
  type MazeResult,
  type NonogramResult,
  type ScrambleResult,
  type SudokuResult,
} from '@lib/puzzles';
import { deckPlace } from '@lib/book/replace';
import {
  JOB_KINDS,
  type Job,
  type JobEvent,
  type JobItem,
  type PuzzleItem,
  type JobKind,
} from './protocol';

export interface RunJobOptions {
  /** Awaited between items so a cancel message can arrive. Default: none. */
  pause?: () => Promise<void>;
  /** Clock in ms for progress throttling. Default `performance.now`. */
  now?: () => number;
  /** Minimum ms between progress events (the start and the end are always sent). Default 50. */
  progressIntervalMs?: number;
}

/** As with mazes: no scramble is shown or exported unchecked. */
function checkedScramble(scramble: ScrambleResult): ScrambleResult {
  const { ok, problems } = verifyScramble(scramble);
  if (!ok) throw new Error(`The word scramble failed its check: ${problems[0]}`);
  return scramble;
}

/** No number fill-in is shown or exported unless its one solution is proved. */
function checkedFillin(puzzle: FillinResult): FillinResult {
  const { ok, problems } = verifyFillin(puzzle);
  if (!ok) throw new Error(`The number fill-in failed its check: ${problems[0]}`);
  return puzzle;
}

/** No crossword is shown or exported unchecked. */
function checkedCrossword(puzzle: CrosswordResult): CrosswordResult {
  const { ok, problems } = verifyCrossword(puzzle);
  if (!ok) throw new Error(`The crossword failed its check: ${problems[0]}`);
  return puzzle;
}

/** No nonogram is shown or exported unchecked. */
function checkedNonogram(puzzle: NonogramResult): NonogramResult {
  const { ok, problems } = verifyNonogram(puzzle);
  if (!ok) throw new Error(`The nonogram failed its check: ${problems[0]}`);
  return puzzle;
}

/** No maze is shown or exported unchecked (the maze generator page says so). */
function checkedMaze(maze: MazeResult): MazeResult {
  const { ok, problems } = verifyMaze(maze);
  if (!ok) throw new Error(`The maze failed its check: ${problems[0]}`);
  return maze;
}

const generators: { [K in JobKind]: (item: Extract<JobItem<JobKind>, { kind: K }>, seed: number) => unknown } = {
  wordsearch: (item, seed) => generateWordSearch({ ...item.options, seed }),
  sudoku: (item, seed) => generateSudoku({ ...item.options, seed }),
  maze: (item, seed) => checkedMaze(generateMaze({ ...item.options, seed })),
  scramble: (item, seed) => checkedScramble(generateScramble({ ...item.options, seed })),
  nonogram: (item, seed) => checkedNonogram(generateNonogram({ ...item.options, seed })),
  crossword: (item, seed) => checkedCrossword(generateCrossword({ ...item.options, seed })),
  fillin: (item, seed) => checkedFillin(generateFillin({ ...item.options, seed })),
};

/** Fresh seeds a repeated sudoku, or a word search whose filler can't be cleaned, tries before the job gives up on it. */
export const REPEAT_TRIES = 30;

/** The sudoku a job has made so far: no puzzle may come twice, and solutions not where avoidable. */
interface Seen {
  puzzles: Set<string>;
  solutions: Set<string>;
}

/**
 * A word search whose filler kept spelling a blocked word (`WordSearchFillError`) is made
 * again from `deriveSeed(seed, 'repeat-N')`, up to `REPEAT_TRIES` times; other errors stand.
 */
/**
 * Another seed also helps a shaped theme puzzle that can't hold its fewest words (R18): it
 * draws other words. Every other word search keeps the words it was asked for.
 */
function makeWordSearch(make: (seed: number) => unknown, seed: number, redraws: boolean): { result: unknown; seed: number } {
  for (let attempt = 0; ; attempt++) {
    const s = attempt === 0 ? seed : deriveSeed(seed, `repeat-${attempt}`);
    try {
      return { result: make(s), seed: s };
    } catch (err) {
      const again = err instanceof WordSearchFillError || (redraws && err instanceof WordSearchFitError);
      if (!again || attempt === REPEAT_TRIES) throw err;
    }
  }
}

/**
 * Makes one item. A sudoku that repeats an earlier one in the job (the same givens, or the
 * same solution when it isn't a deck's) is made again from `deriveSeed(seed, 'repeat-N')`
 * until it is new; a repeated solution is kept when no fresh one turns up in
 * `REPEAT_TRIES` (a 4 × 4 job past 288 grids), a repeated puzzle never. Repeats need a
 * tiny 4 × 4 or 6 × 6 space to happen at all: on 9 × 9 the first try always stands.
 */
const redraws = ({ options }: Extract<JobItem, { kind: 'wordsearch' }>): boolean => options.shape !== undefined && options.fallbackWordCounts !== undefined;

function makeItem(item: JobItem<JobKind>, seed: number, seen: Seen): { result: unknown; seed: number } {
  const make = (s: number) => (generators[item.kind] as (item: JobItem<JobKind>, seed: number) => unknown)(item, s);
  if (item.kind === 'wordsearch') return makeWordSearch(make, seed, redraws(item));
  const first = make(seed);
  if (item.kind !== 'sudoku') return { result: first, seed };
  const keys = (r: SudokuResult) => ({ puzzle: r.puzzle.join(''), solution: r.solution.join(''), fixed: r.settings.deck !== undefined });
  let fallback: { result: SudokuResult; seed: number } | null = null;
  for (let attempt = 0; attempt <= REPEAT_TRIES; attempt++) {
    const s = attempt === 0 ? seed : deriveSeed(seed, `repeat-${attempt}`);
    const result = attempt === 0 ? (first as SudokuResult) : (make(s) as SudokuResult);
    const k = keys(result);
    if (seen.puzzles.has(k.puzzle)) continue;
    if (!k.fixed && seen.solutions.has(k.solution)) {
      fallback ??= { result, seed: s };
      continue;
    }
    fallback = { result, seed: s };
    break;
  }
  if (!fallback) throw new Error(`Could not make a sudoku different from the earlier ones in this job in ${REPEAT_TRIES} tries.`);
  seen.puzzles.add(fallback.result.puzzle.join(''));
  seen.solutions.add(fallback.result.solution.join(''));
  return fallback;
}

/**
 * The replacement for an item with `take`: made from that take's own seed, outside the
 * repeat check (the book chooses takes that don't repeat). A 4 × 4 takes its solution from
 * the far end of its section's deck (`deckPlace`), away from the section's own puzzles. A
 * word scramble leaves its section's deal, so the seed picks other words from the list.
 */
function makeTake(item: JobItem<JobKind>, seed: number): { result: unknown; seed: number } {
  const own = deriveSeed(seed, `new-${item.take}`);
  if (item.kind === 'sudoku') {
    const { deck, ...rest } = item.options;
    const options = deck ? { ...rest, deck: { seed: deck.seed, index: deckPlace(item.take!) } } : rest;
    return { result: generators.sudoku({ ...item, options }, own), seed: own };
  }
  if (item.kind === 'scramble') {
    const { deck: _, ...options } = item.options;
    return { result: generators.scramble({ ...item, options }, own), seed: own };
  }
  const make = (s: number) => (generators[item.kind] as (item: JobItem<JobKind>, seed: number) => unknown)(item, s);
  return item.kind === 'wordsearch' ? makeWordSearch(make, own, redraws(item)) : { result: make(own), seed: own };
}

const isKind = (kind: unknown): kind is JobKind => JOB_KINDS.includes(kind as JobKind);

/** Messages count items from 1 ("Item 2"); the `index` fields count from 0. */
const itemName = (index: number, label: string) => `Item ${index + 1} ("${label}")`;

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

class BadJob extends Error {
  constructor(
    message: string,
    readonly index?: number,
    readonly label?: string,
  ) {
    super(message);
  }
}

/** Checks a job that came through postMessage, so nothing about its shape is trusted. */
function validate(job: Job<JobKind>): void {
  if (typeof job !== 'object' || job === null) throw new BadJob('A job must be an object.');
  if (typeof job.jobId !== 'string' || job.jobId === '') throw new BadJob('A job needs a non-empty jobId.');
  try {
    seedToUint32(job.bookSeed);
  } catch (err) {
    throw new BadJob(`Bad bookSeed: ${errorMessage(err)}`);
  }
  if (job.onItemError !== undefined && job.onItemError !== 'abort' && job.onItemError !== 'continue') {
    throw new BadJob(`onItemError must be "abort" or "continue", got "${String(job.onItemError)}".`);
  }
  if (!Array.isArray(job.items)) throw new BadJob('A job needs an items array.');

  const labels = new Set<string>();
  job.items.forEach((item: JobItem<JobKind>, index) => {
    if (typeof item !== 'object' || item === null) throw new BadJob(`Item ${index + 1} must be an object.`, index);
    const { label, kind } = item;
    if (typeof label !== 'string' || label === '') {
      throw new BadJob(`Item ${index + 1} needs a non-empty label.`, index);
    }
    if (!isKind(kind)) {
      throw new BadJob(
        `${itemName(index, label)} has unknown kind "${String(kind)}". Use ${JOB_KINDS.join(', ')}.`,
        index,
        label,
      );
    }
    if (typeof item.options !== 'object' || item.options === null) {
      throw new BadJob(`${itemName(index, label)} needs an options object.`, index, label);
    }
    if (item.take !== undefined && !(Number.isInteger(item.take) && item.take >= 1)) {
      throw new BadJob(`${itemName(index, label)} has a bad take.`, index, label);
    }
    if (labels.has(label)) {
      throw new BadJob(
        `${itemName(index, label)} has a duplicate label "${label}". Labels seed the puzzles, so each must be unique.`,
        index,
        label,
      );
    }
    labels.add(label);
  });
}

/**
 * Makes every item of `job` in order, each seeded with `deriveSeed(job.bookSeed, label)`
 * (a sudoku that repeats an earlier one in the job, or a word search whose filler can't be
 * cleaned, is made again from a seed derived from that one: makeItem, makeWordSearch).
 * Emits progress (throttled), one item or item-error event per item, and exactly one
 * of complete, cancelled or fatal at the end. `isCancelled` is checked before each item.
 * Never throws: every failure becomes an event.
 */
export async function runJob(
  job: Job,
  send: (event: JobEvent) => void,
  isCancelled: () => boolean,
  { pause, now = () => performance.now(), progressIntervalMs = 50 }: RunJobOptions = {},
): Promise<void> {
  // Typed for the book's kinds; a maker's job may also hold the other JOB_KINDS (see PuzzleRunner).
  const emit = send as (event: JobEvent<JobKind>) => void;
  try {
    validate(job);
  } catch (err) {
    if (!(err instanceof BadJob)) throw err;
    const fatal: JobEvent = { type: 'fatal', code: 'bad-job', message: err.message };
    if (err.index !== undefined) fatal.index = err.index;
    if (err.label !== undefined) fatal.label = err.label;
    emit(fatal);
    return;
  }

  const total = job.items.length;
  const abortOnError = job.onItemError !== 'continue';
  let done = 0;
  let failed = 0;

  try {
    if (isCancelled()) {
      emit({ type: 'cancelled', done, total });
      return;
    }
    emit({ type: 'progress', done, total });
    let lastProgress = now();
    const seen: Seen = { puzzles: new Set(), solutions: new Set() };

    for (const [index, item] of (job.items as JobItem<JobKind>[]).entries()) {
      if (index > 0 && pause) await pause();
      if (isCancelled()) {
        emit({ type: 'cancelled', done, total });
        return;
      }

      const { kind, label } = item;
      let seed = deriveSeed(job.bookSeed, label);
      // Only the engine call is guarded: an emit failure is not the item's fault.
      let outcome: { result: unknown; replaces?: SudokuResult['rating'] } | { error: string; code: 'engine' | 'filler' };
      try {
        // A replaced word search or maze needs no original; a sudoku's is part of the repeat check and the order.
        const original = item.take === undefined || item.kind === 'sudoku' ? makeItem(item, seed, seen) : null;
        const made = item.take === undefined ? original! : makeTake(item, seed);
        seed = made.seed;
        outcome = { result: made.result, ...(item.take !== undefined && item.kind === 'sudoku' && { replaces: (original!.result as SudokuResult).rating }) };
      } catch (err) {
        outcome = { error: errorMessage(err), code: err instanceof WordSearchFillError ? 'filler' : 'engine' };
      }
      done++;
      if ('result' in outcome) {
        const { result, replaces } = outcome;
        emit({ type: 'item', index, label, kind, seed, result, ...(replaces && { replaces }) } as PuzzleItem<JobKind>);
      } else {
        failed++;
        const { error: message, code } = outcome;
        emit({ type: 'item-error', index, label, kind, seed, code, message });
        if (abortOnError) {
          emit({
            type: 'fatal',
            code: code === 'filler' ? 'filler' : 'item-failed',
            message: `${itemName(index, label)} failed: ${message}`,
            index,
            label,
          });
          return;
        }
      }

      const t = now();
      if (done === total || t - lastProgress >= progressIntervalMs) {
        emit({ type: 'progress', done, total });
        lastProgress = t;
      }
    }
    emit({ type: 'complete', total, failed });
  } catch (err) {
    emit({ type: 'fatal', code: 'internal', message: `Puzzle job failed unexpectedly: ${errorMessage(err)}` });
  }
}
