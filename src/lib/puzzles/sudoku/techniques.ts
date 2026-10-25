import type { Geometry } from './geometry';
import { digitOf, popcount } from './solver';
import type { SudokuDifficulty, Technique } from './types';

/**
 * Pencil-mark state for the human-style rater: placed values plus a candidate bitmask
 * per empty cell (digit d is bit d − 1; 0 for filled cells).
 *
 * Each technique below looks for its pattern, applies ONE instance of it (one
 * placement, or one set of eliminations) and returns true, or returns false if the
 * pattern is not there or would eliminate nothing. Units are scanned rows, columns,
 * boxes; cells and digits in ascending order, so results are deterministic.
 */
export interface CandidateState {
  readonly geom: Geometry;
  values: number[];
  cands: number[];
  /** Empty cells left. */
  empty: number;
}

export const bitOf = (digit: number): number => 1 << (digit - 1);

/** The digits in a candidate mask, ascending. */
export function digitsOf(mask: number): number[] {
  const out: number[] = [];
  for (let m = mask; m !== 0; m &= m - 1) out.push(digitOf(m & -m));
  return out;
}

/** Candidates for every empty cell of `puzzle`; null if two givens conflict. */
export function createState(puzzle: readonly number[], geom: Geometry): CandidateState | null {
  const state: CandidateState = {
    geom,
    values: new Array<number>(geom.cellCount).fill(0),
    cands: new Array<number>(geom.cellCount).fill(geom.full),
    empty: geom.cellCount,
  };
  for (let i = 0; i < geom.cellCount; i++) {
    const v = puzzle[i];
    if (v === 0) continue;
    if (!(state.cands[i] & bitOf(v))) return null;
    placeDigit(state, i, v);
  }
  return state;
}

export function placeDigit(state: CandidateState, cell: number, digit: number): void {
  const bit = bitOf(digit);
  state.values[cell] = digit;
  state.cands[cell] = 0;
  state.empty--;
  for (const p of state.geom.peers[cell]) state.cands[p] &= ~bit;
}

/** Removes `mask` from each cell; true if anything was removed. */
function eliminate(state: CandidateState, cells: Iterable<number>, mask: number): boolean {
  let changed = false;
  for (const i of cells) {
    if (state.cands[i] & mask) {
      state.cands[i] &= ~mask;
      changed = true;
    }
  }
  return changed;
}

/** All k-element combinations of `items`, in lexicographic order. */
function* combinations<T>(items: readonly T[], k: number, start = 0, picked: T[] = []): Generator<T[]> {
  if (picked.length === k) {
    yield picked.slice();
    return;
  }
  for (let i = start; i <= items.length - (k - picked.length); i++) {
    picked.push(items[i]);
    yield* combinations(items, k, i + 1, picked);
    picked.pop();
  }
}

/** Cells of `unit` that still have `digit` as a candidate. */
function positions(state: CandidateState, unit: readonly number[], bit: number): number[] {
  return unit.filter((i) => state.cands[i] & bit);
}

// Easy -------------------------------------------------------------------------------

/** Digits that are a candidate in exactly one cell of `unit`, as a mask. */
export function onlyOnce(cands: readonly number[], unit: readonly number[]): number {
  let once = 0;
  let twice = 0;
  for (const i of unit) {
    twice |= once & cands[i];
    once |= cands[i];
  }
  return once & ~twice;
}

/** A digit that fits only one cell of a unit goes there (lowest such digit first). */
export function hiddenSingle(state: CandidateState): boolean {
  for (const unit of state.geom.units) {
    const single = onlyOnce(state.cands, unit);
    if (single === 0) continue;
    const bit = single & -single;
    const cell = unit.find((i) => state.cands[i] & bit);
    if (cell === undefined) continue; // unreachable: the digit is in exactly one cell
    placeDigit(state, cell, digitOf(bit));
    return true;
  }
  return false;
}

/** A cell with one candidate left takes it. */
export function nakedSingle(state: CandidateState): boolean {
  for (let i = 0; i < state.geom.cellCount; i++) {
    const m = state.cands[i];
    if (m !== 0 && (m & (m - 1)) === 0) {
      placeDigit(state, i, digitOf(m));
      return true;
    }
  }
  return false;
}

// Medium -----------------------------------------------------------------------------

/**
 * Pointing pairs/triples: if a digit's cells in a box all lie in one row (or column),
 * it can go nowhere else in that row (or column).
 */
export function pointing(state: CandidateState): boolean {
  const { geom } = state;
  for (let b = 0; b < geom.n; b++) {
    const box = geom.units[2 * geom.n + b];
    for (let d = 1; d <= geom.n; d++) {
      const bit = bitOf(d);
      const where = positions(state, box, bit);
      if (where.length < 2) continue;
      for (const [lineOf, offset] of [[geom.rowOf, 0], [geom.colOf, geom.n]] as const) {
        const line = lineOf[where[0]];
        if (!where.every((i) => lineOf[i] === line)) continue;
        const rest = geom.units[offset + line].filter((i) => geom.boxOf[i] !== b);
        if (eliminate(state, rest, bit)) return true;
      }
    }
  }
  return false;
}

/**
 * Box-line reduction (claiming): if a digit's cells in a row (or column) all lie in
 * one box, it can go nowhere else in that box.
 */
export function boxLineReduction(state: CandidateState): boolean {
  const { geom } = state;
  for (let u = 0; u < 2 * geom.n; u++) {
    const line = geom.units[u];
    const lineOf = u < geom.n ? geom.rowOf : geom.colOf;
    for (let d = 1; d <= geom.n; d++) {
      const bit = bitOf(d);
      const where = positions(state, line, bit);
      if (where.length < 2) continue;
      const b = geom.boxOf[where[0]];
      if (!where.every((i) => geom.boxOf[i] === b)) continue;
      const rest = geom.units[2 * geom.n + b].filter((i) => lineOf[i] !== lineOf[where[0]]);
      if (eliminate(state, rest, bit)) return true;
    }
  }
  return false;
}

/** k cells of a unit whose candidates together are exactly k digits own those digits. */
function nakedSubset(state: CandidateState, k: number): boolean {
  for (const unit of state.geom.units) {
    const small = unit.filter((i) => {
      const c = popcount(state.cands[i]);
      return c >= 2 && c <= k;
    });
    for (const group of combinations(small, k)) {
      const union = group.reduce((m, i) => m | state.cands[i], 0);
      if (popcount(union) !== k) continue;
      const rest = unit.filter((i) => state.cands[i] !== 0 && !group.includes(i));
      if (eliminate(state, rest, union)) return true;
    }
  }
  return false;
}

/** k digits that fit only the same k cells of a unit: those cells hold nothing else. */
function hiddenSubset(state: CandidateState, k: number): boolean {
  const { geom } = state;
  for (const unit of geom.units) {
    const where = new Map<number, number[]>();
    for (let d = 1; d <= geom.n; d++) {
      const cells = positions(state, unit, bitOf(d));
      if (cells.length >= 2 && cells.length <= k) where.set(d, cells);
    }
    for (const digits of combinations([...where.keys()], k)) {
      const cells = new Set(digits.flatMap((d) => where.get(d) ?? []));
      if (cells.size !== k) continue;
      const keep = digits.reduce((m, d) => m | bitOf(d), 0);
      if (eliminate(state, cells, geom.full & ~keep)) return true;
    }
  }
  return false;
}

export const nakedPair = (state: CandidateState): boolean => nakedSubset(state, 2);
export const hiddenPair = (state: CandidateState): boolean => hiddenSubset(state, 2);

// Hard -------------------------------------------------------------------------------

export const nakedTriple = (state: CandidateState): boolean => nakedSubset(state, 3);
export const hiddenTriple = (state: CandidateState): boolean => hiddenSubset(state, 3);

/**
 * Fish of size k (X-wing k = 2, swordfish k = 3): if a digit's cells in k rows lie in
 * just k columns, it can go nowhere else in those columns (and the same with rows and
 * columns swapped).
 */
function fish(state: CandidateState, k: number): boolean {
  const { geom } = state;
  const { n } = geom;
  for (let d = 1; d <= n; d++) {
    const bit = bitOf(d);
    for (const [base, cover, crossOf] of [
      [0, n, geom.colOf],
      [n, 0, geom.rowOf],
    ] as const) {
      // Base lines where the digit has 2…k cells, with the cross lines they occupy.
      const lines: { line: number; cross: number }[] = [];
      for (let l = 0; l < n; l++) {
        const where = positions(state, geom.units[base + l], bit);
        if (where.length < 2 || where.length > k) continue;
        lines.push({ line: base + l, cross: where.reduce((m, i) => m | (1 << crossOf[i]), 0) });
      }
      for (const group of combinations(lines, k)) {
        const cross = group.reduce((m, l) => m | l.cross, 0);
        if (popcount(cross) !== k) continue;
        const baseLines = new Set(group.map((l) => l.line));
        const targets: number[] = [];
        for (let x = 0; x < n; x++) {
          if (!(cross & (1 << x))) continue;
          for (const i of geom.units[cover + x]) {
            if (!geom.unitsOf[i].some((u) => baseLines.has(u))) targets.push(i);
          }
        }
        if (eliminate(state, targets, bit)) return true;
      }
    }
  }
  return false;
}

export const xWing = (state: CandidateState): boolean => fish(state, 2);

/** Cells, other than `cells` themselves, that see every cell in `cells`. */
function seenByAll(state: CandidateState, cells: readonly number[]): number[] {
  const [first, ...others] = cells;
  return state.geom.peers[first].filter(
    (i) => !cells.includes(i) && others.every((c) => state.geom.isPeer(c, i)),
  );
}

type Pair = readonly [number, number];

/** Conjugate pairs: the two cells of each row (`offset` 0) or column (n) where a digit fits exactly twice. */
function conjugatePairs(state: CandidateState, bit: number, offset: number): Pair[] {
  const pairs: Pair[] = [];
  for (let l = 0; l < state.geom.n; l++) {
    const where = positions(state, state.geom.units[offset + l], bit);
    if (where.length === 2) pairs.push([where[0], where[1]]);
  }
  return pairs;
}

/**
 * Two conjugate pairs a1–a2 and b1–b2 of one digit, joined where a1 sees b1: one of a2
 * and b2 holds the digit (if a2 does not, a1 does, so b1 does not, so b2 does). The
 * digit goes from every cell that sees both a2 and b2. `joined(a1, b1, a2, b2)` picks
 * the shape (skyscraper, 2-string kite).
 */
function twoLinks(
  state: CandidateState,
  bit: number,
  pairsA: readonly Pair[],
  pairsB: readonly Pair[],
  joined: (a1: number, b1: number, a2: number, b2: number) => boolean,
): boolean {
  for (const pa of pairsA) {
    for (const pb of pairsB) {
      for (const [a1, a2] of [pa, [pa[1], pa[0]]]) {
        for (const [b1, b2] of [pb, [pb[1], pb[0]]]) {
          if (new Set([a1, a2, b1, b2]).size !== 4 || !joined(a1, b1, a2, b2)) continue;
          if (eliminate(state, seenByAll(state, [a2, b2]), bit)) return true;
        }
      }
    }
  }
  return false;
}

/**
 * Skyscraper: a digit fits exactly two cells in each of two rows, and one end of each
 * shares a column (the base). One of the other two ends (the roofs) holds the digit.
 * The same with rows and columns swapped. Roofs in one column would be an X-wing.
 */
export function skyscraper(state: CandidateState): boolean {
  const { geom } = state;
  for (let d = 1; d <= geom.n; d++) {
    const bit = bitOf(d);
    for (const [offset, crossOf] of [[0, geom.colOf], [geom.n, geom.rowOf]] as const) {
      const pairs = conjugatePairs(state, bit, offset);
      const joined = (a1: number, b1: number, a2: number, b2: number) =>
        crossOf[a1] === crossOf[b1] && crossOf[a2] !== crossOf[b2];
      if (twoLinks(state, bit, pairs, pairs, joined)) return true;
    }
  }
  return false;
}

/**
 * 2-string kite: a digit fits exactly two cells in a row and two in a column, and one
 * end of each lies in the same box. One of the other two ends holds the digit.
 */
export function twoStringKite(state: CandidateState): boolean {
  const { geom } = state;
  for (let d = 1; d <= geom.n; d++) {
    const bit = bitOf(d);
    const joined = (a1: number, b1: number) => geom.boxOf[a1] === geom.boxOf[b1];
    if (twoLinks(state, bit, conjugatePairs(state, bit, 0), conjugatePairs(state, bit, geom.n), joined)) {
      return true;
    }
  }
  return false;
}

// Expert -----------------------------------------------------------------------------

export const swordfish = (state: CandidateState): boolean => fish(state, 3);

/**
 * XY-wing: a pivot {x,y} sees pincers {x,z} and {y,z}. Whichever value the pivot takes,
 * one pincer is z, so z goes from every cell that sees both pincers.
 */
export function xyWing(state: CandidateState): boolean {
  const { geom, cands } = state;
  for (let p = 0; p < geom.cellCount; p++) {
    if (popcount(cands[p]) !== 2) continue;
    const wings = geom.peers[p].filter((i) => {
      const m = cands[i];
      return popcount(m) === 2 && popcount(m & cands[p]) === 1;
    });
    for (const [a, b] of combinations(wings, 2)) {
      const z = cands[a] & cands[b];
      if (popcount(z) !== 1 || z & cands[p]) continue;
      if ((cands[a] | cands[b] | cands[p]) !== (cands[p] | z)) continue;
      if (eliminate(state, seenByAll(state, [a, b]), z)) return true;
    }
  }
  return false;
}

/**
 * XYZ-wing: a pivot {x,y,z} sees pincers {x,z} and {y,z}. One of the three is z, so z
 * goes from every cell that sees the pivot and both pincers.
 */
export function xyzWing(state: CandidateState): boolean {
  const { geom, cands } = state;
  for (let p = 0; p < geom.cellCount; p++) {
    if (popcount(cands[p]) !== 3) continue;
    const wings = geom.peers[p].filter(
      (i) => popcount(cands[i]) === 2 && (cands[i] & ~cands[p]) === 0,
    );
    for (const [a, b] of combinations(wings, 2)) {
      const z = cands[a] & cands[b];
      if (popcount(z) !== 1 || (cands[a] | cands[b]) !== cands[p]) continue;
      if (eliminate(state, seenByAll(state, [p, a, b]), z)) return true;
    }
  }
  return false;
}

export interface TechniqueInfo {
  name: Technique;
  band: SudokuDifficulty;
  /** Score per step. */
  weight: number;
  apply: (state: CandidateState) => boolean;
}

/** In the order the rater tries them: the easiest available step is always taken. */
export const TECHNIQUES: readonly TechniqueInfo[] = Object.freeze([
  { name: 'hiddenSingle', band: 'easy', weight: 1, apply: hiddenSingle },
  { name: 'nakedSingle', band: 'easy', weight: 2, apply: nakedSingle },
  { name: 'pointing', band: 'medium', weight: 6, apply: pointing },
  { name: 'boxLineReduction', band: 'medium', weight: 6, apply: boxLineReduction },
  { name: 'nakedPair', band: 'medium', weight: 8, apply: nakedPair },
  { name: 'hiddenPair', band: 'medium', weight: 10, apply: hiddenPair },
  { name: 'nakedTriple', band: 'hard', weight: 15, apply: nakedTriple },
  { name: 'hiddenTriple', band: 'hard', weight: 18, apply: hiddenTriple },
  { name: 'xWing', band: 'hard', weight: 20, apply: xWing },
  { name: 'skyscraper', band: 'hard', weight: 22, apply: skyscraper },
  { name: 'twoStringKite', band: 'hard', weight: 22, apply: twoStringKite },
  { name: 'swordfish', band: 'expert', weight: 30, apply: swordfish },
  { name: 'xyWing', band: 'expert', weight: 30, apply: xyWing },
  { name: 'xyzWing', band: 'expert', weight: 35, apply: xyzWing },
]);

/** The public technique table: name, difficulty band and score weight, easiest first. */
export const SUDOKU_TECHNIQUES: readonly Omit<TechniqueInfo, 'apply'>[] = Object.freeze(
  TECHNIQUES.map(({ name, band, weight }) => Object.freeze({ name, band, weight })),
);
