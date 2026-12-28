/**
 * Messages between the page and the puzzle worker. Everything here is plain data, so it
 * survives `postMessage` (structured clone). Every message carries `protocolVersion`;
 * a side that receives another version rejects the message instead of guessing.
 */
import type {
  CrosswordOptions,
  CrosswordResult,
  FillinOptions,
  FillinResult,
  MazeOptions,
  MazeResult,
  NonogramOptions,
  NonogramResult,
  ScrambleOptions,
  ScrambleResult,
  Seed,
  SudokuOptions,
  SudokuResult,
  WordSearchOptions,
  WordSearchResult,
} from '@lib/puzzles';

/** Bump when a message shape changes. */
export const PROTOCOL_VERSION = 1;

export const PUZZLE_KINDS = ['wordsearch', 'sudoku', 'maze', 'scramble', 'fillin', 'crossword'] as const;
export type PuzzleKind = (typeof PUZZLE_KINDS)[number];

/** What a job can make: the book's puzzle kinds, which the makers' jobs share. */
export const JOB_KINDS = [...PUZZLE_KINDS, 'nonogram'] as const;
export type JobKind = (typeof JOB_KINDS)[number];

/** Engine options per kind. The seed is not given: it is derived from the book seed. */
export interface PuzzleOptionsByKind {
  crossword: Omit<CrosswordOptions, 'seed'>;
  nonogram: Omit<NonogramOptions, 'seed'>;
  wordsearch: Omit<WordSearchOptions, 'seed'>;
  sudoku: Omit<SudokuOptions, 'seed'>;
  maze: Omit<MazeOptions, 'seed'>;
  scramble: Omit<ScrambleOptions, 'seed'>;
  fillin: Omit<FillinOptions, 'seed'>;
}

export interface PuzzleResultByKind {
  crossword: CrosswordResult;
  nonogram: NonogramResult;
  wordsearch: WordSearchResult;
  sudoku: SudokuResult;
  maze: MazeResult;
  scramble: ScrambleResult;
  fillin: FillinResult;
}

/**
 * One puzzle to make. `label` names it within the job and seeds it:
 * `deriveSeed(job.bookSeed, label)`. Labels must be unique within a job. With `take` (a
 * book's "New puzzle"), the result is another puzzle from a seed derived from that one;
 * a sudoku's original is still made first, so later items' repeat checks don't change.
 */
export type JobItem<Kinds extends JobKind = PuzzleKind> = {
  [K in JobKind]: { kind: K; label: string; options: PuzzleOptionsByKind[K]; take?: number };
}[Kinds];

/** 'abort' (default): stop at the first failed item. 'continue': report it and go on. */
export type OnItemError = 'abort' | 'continue';

export interface Job<Kinds extends JobKind = PuzzleKind> {
  jobId: string;
  bookSeed: Seed;
  items: JobItem<Kinds>[];
  onItemError?: OnItemError;
}

/**
 * Why something failed:
 * - `engine`: the engine threw for this item (bad options, impossible puzzle).
 * - `filler`: a word search's filler kept spelling a word kept out of puzzles (a blocked
 *   word, or a second copy of a listed one), from every fresh seed `runJob` tried. Also the
 *   fatal code when such an item stops the job, so a page can say what to do.
 * - `bad-job`: the job is malformed (unknown kind, duplicate label, bad seed, …).
 * - `protocol`: a message had the wrong shape or `protocolVersion`.
 * - `busy`: the worker got a second job while one was running.
 * - `item-failed`: an item failed and `onItemError` is 'abort'.
 * - `internal`: a bug in the worker code itself.
 */
export type ErrorCode = 'engine' | 'filler' | 'bad-job' | 'protocol' | 'busy' | 'item-failed' | 'internal';

/** A finished puzzle, with the seed it was made from (to record or regenerate it). */
export type PuzzleItem<Kinds extends JobKind = PuzzleKind> = {
  [K in JobKind]: {
    type: 'item';
    index: number;
    label: string;
    kind: K;
    seed: number;
    result: PuzzleResultByKind[K];
    /** A replaced sudoku: the original's rating, which keeps its place in an easiest-first section. */
    replaces?: SudokuResult['rating'];
  };
}[Kinds];

/** An item the engine could not make. */
export interface PuzzleItemError {
  type: 'item-error';
  index: number;
  label: string;
  kind: JobKind;
  seed: number;
  code: ErrorCode;
  message: string;
}

export interface ProgressEvent {
  type: 'progress';
  /** Items finished, failed ones included. */
  done: number;
  total: number;
}

export interface CompleteEvent {
  type: 'complete';
  total: number;
  failed: number;
}

export interface CancelledEvent {
  type: 'cancelled';
  done: number;
  total: number;
}

/** The job stopped. `index` and `label` are set when one item caused it. */
export interface FatalEvent {
  type: 'fatal';
  code: ErrorCode;
  message: string;
  index?: number;
  label?: string;
}

/** What `runJob` emits. Exactly one of complete, cancelled or fatal ends a job. */
export type JobEvent<Kinds extends JobKind = PuzzleKind> =
  | ProgressEvent
  | PuzzleItem<Kinds>
  | PuzzleItemError
  | CompleteEvent
  | CancelledEvent
  | FatalEvent;

interface Envelope {
  protocolVersion: number;
  jobId: string;
}

/** Page → worker. */
export type WorkerRequest =
  | { type: 'run'; protocolVersion: number; job: Job }
  | ({ type: 'cancel' } & Envelope);

/** Worker → page: a job event, addressed to its job. */
export type WorkerEvent = JobEvent & Envelope;
