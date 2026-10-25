import { describe, expect, it } from 'vitest';
import { cell } from './__tests__/fixtures';
import { geometry } from './geometry';
import {
  boxLineReduction,
  createState,
  digitsOf,
  hiddenPair,
  hiddenSingle,
  hiddenTriple,
  nakedPair,
  nakedSingle,
  nakedTriple,
  pointing,
  swordfish,
  TECHNIQUES,
  xWing,
  xyWing,
  xyzWing,
  type CandidateState,
} from './techniques';

// Candidate states built by hand: an empty grid where every cell starts with all nine
// candidates, then individual candidates are set or removed to create one pattern.

const g = geometry();

function blank(): CandidateState {
  const state = createState(new Array<number>(81).fill(0), g);
  if (!state) throw new Error('blank state');
  return state;
}

const mask = (digits: readonly number[]) => digits.reduce((m, d) => m | (1 << (d - 1)), 0);

function only(s: CandidateState, i: number, digits: readonly number[]) {
  s.cands[i] = mask(digits);
}

function remove(s: CandidateState, cells: readonly number[], digit: number) {
  for (const i of cells) s.cands[i] &= ~mask([digit]);
}

const row = (r: number) => g.units[r];
const box = (b: number) => g.units[18 + b];
const has = (s: CandidateState, i: number, d: number) => digitsOf(s.cands[i]).includes(d);

/** Cells whose candidates changed between two snapshots. */
function changed(before: readonly number[], s: CandidateState): number[] {
  return before.flatMap((m, i) => (m !== s.cands[i] ? [i] : []));
}

describe('technique table', () => {
  it('lists every technique once, easiest band first', () => {
    expect(TECHNIQUES.map((t) => t.name)).toEqual([
      'hiddenSingle',
      'nakedSingle',
      'pointing',
      'boxLineReduction',
      'nakedPair',
      'hiddenPair',
      'nakedTriple',
      'hiddenTriple',
      'xWing',
      'swordfish',
      'xyWing',
      'xyzWing',
    ]);
    const bands = ['easy', 'medium', 'hard', 'expert'];
    const order = TECHNIQUES.map((t) => bands.indexOf(t.band));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(TECHNIQUES.filter((t) => t.band === 'expert').map((t) => t.name)).toEqual([
      'swordfish',
      'xyWing',
      'xyzWing',
    ]);
  });

  it('finds nothing on an untouched blank grid', () => {
    for (const t of TECHNIQUES) {
      const s = blank();
      expect(t.apply(s), t.name).toBe(false);
      expect(s.cands.every((m) => m === 0x1ff), t.name).toBe(true);
    }
  });
});

describe('createState()', () => {
  it('removes the givens from their peers', () => {
    const puzzle = new Array<number>(81).fill(0);
    puzzle[cell(0, 0)] = 5;
    const s = createState(puzzle, g)!;
    expect(s.cands[cell(0, 0)]).toBe(0);
    expect(has(s, cell(0, 8), 5)).toBe(false);
    expect(has(s, cell(8, 0), 5)).toBe(false);
    expect(has(s, cell(2, 2), 5)).toBe(false);
    expect(has(s, cell(4, 4), 5)).toBe(true);
    expect(s.empty).toBe(80);
  });

  it('returns null for conflicting givens', () => {
    const puzzle = new Array<number>(81).fill(0);
    puzzle[0] = 5;
    puzzle[1] = 5;
    expect(createState(puzzle, g)).toBeNull();
  });
});

describe('easy techniques', () => {
  it('nakedSingle places the only candidate of a cell and clears it from peers', () => {
    const s = blank();
    only(s, cell(4, 4), [5]);
    expect(nakedSingle(s)).toBe(true);
    expect(s.values[cell(4, 4)]).toBe(5);
    expect(s.cands[cell(4, 4)]).toBe(0);
    expect(has(s, cell(4, 0), 5)).toBe(false);
    expect(has(s, cell(0, 4), 5)).toBe(false);
    expect(has(s, cell(3, 3), 5)).toBe(false);
    expect(s.empty).toBe(80);
  });

  it('hiddenSingle places a digit that fits only one cell of a unit', () => {
    const s = blank();
    remove(s, row(0).filter((i) => i !== cell(0, 3)), 7);
    expect(hiddenSingle(s)).toBe(true);
    expect(s.values[cell(0, 3)]).toBe(7);
    expect(has(s, cell(5, 3), 7)).toBe(false);
  });
});

describe('medium techniques', () => {
  it('pointing: a digit confined to one row of a box leaves the rest of that row', () => {
    const s = blank();
    // In box 0, digit 4 fits only (0,0) and (0,1).
    remove(s, box(0).filter((i) => i !== cell(0, 0) && i !== cell(0, 1)), 4);
    const before = s.cands.slice();
    expect(pointing(s)).toBe(true);
    for (let c = 3; c < 9; c++) expect(has(s, cell(0, c), 4)).toBe(false);
    expect(changed(before, s)).toEqual([3, 4, 5, 6, 7, 8].map((c) => cell(0, c)));
  });

  it('pointing works along a column too', () => {
    const s = blank();
    remove(s, box(4).filter((i) => i !== cell(3, 5) && i !== cell(5, 5)), 2);
    expect(pointing(s)).toBe(true);
    expect([0, 1, 2, 6, 7, 8].every((r) => !has(s, cell(r, 5), 2))).toBe(true);
    expect(has(s, cell(4, 4), 2)).toBe(false); // removed above, unchanged
    expect(has(s, cell(0, 4), 2)).toBe(true);
  });

  it('boxLineReduction: a digit confined to one box within a row leaves the rest of that box', () => {
    const s = blank();
    remove(s, row(0).filter((i) => i !== cell(0, 0) && i !== cell(0, 1)), 4);
    const before = s.cands.slice();
    expect(boxLineReduction(s)).toBe(true);
    expect(changed(before, s)).toEqual([cell(1, 0), cell(1, 1), cell(1, 2), cell(2, 0), cell(2, 1), cell(2, 2)]);
    expect(has(s, cell(1, 0), 4)).toBe(false);
  });

  it('nakedPair: two cells of a unit holding the same two candidates clear them from the unit', () => {
    const s = blank();
    only(s, cell(0, 0), [1, 2]);
    only(s, cell(0, 5), [1, 2]);
    expect(nakedPair(s)).toBe(true);
    for (let c = 1; c < 9; c++) {
      if (c === 5) continue;
      expect(has(s, cell(0, c), 1) || has(s, cell(0, c), 2)).toBe(false);
    }
    expect(s.cands[cell(0, 0)]).toBe(mask([1, 2]));
    expect(has(s, cell(1, 0), 1)).toBe(true); // other units untouched
  });

  it('hiddenPair: two digits confined to the same two cells strip those cells', () => {
    const s = blank();
    remove(s, row(0).filter((i) => i !== cell(0, 2) && i !== cell(0, 5)), 3);
    remove(s, row(0).filter((i) => i !== cell(0, 2) && i !== cell(0, 5)), 6);
    const before = s.cands.slice();
    expect(hiddenPair(s)).toBe(true);
    expect(s.cands[cell(0, 2)]).toBe(mask([3, 6]));
    expect(s.cands[cell(0, 5)]).toBe(mask([3, 6]));
    expect(changed(before, s)).toEqual([cell(0, 2), cell(0, 5)]);
  });
});

describe('hard techniques', () => {
  it('nakedTriple: three cells sharing three candidates clear them from the unit', () => {
    const s = blank();
    only(s, cell(0, 0), [1, 2]);
    only(s, cell(0, 4), [2, 3]);
    only(s, cell(0, 8), [1, 3]);
    expect(nakedPair(s)).toBe(false);
    expect(nakedTriple(s)).toBe(true);
    for (const c of [1, 2, 3, 5, 6, 7]) {
      for (const d of [1, 2, 3]) expect(has(s, cell(0, c), d)).toBe(false);
    }
  });

  it('hiddenTriple: three digits confined to three cells strip those cells', () => {
    const s = blank();
    const keep = [cell(0, 1), cell(0, 3), cell(0, 7)];
    for (const d of [4, 5, 6]) remove(s, row(0).filter((i) => !keep.includes(i)), d);
    remove(s, [cell(0, 1)], 6); // each digit need not be in all three cells
    expect(hiddenPair(s)).toBe(false);
    expect(hiddenTriple(s)).toBe(true);
    expect(s.cands[cell(0, 1)]).toBe(mask([4, 5]));
    expect(s.cands[cell(0, 3)]).toBe(mask([4, 5, 6]));
    expect(s.cands[cell(0, 7)]).toBe(mask([4, 5, 6]));
  });

  it('xWing: a digit in the same two columns of two rows leaves the rest of those columns', () => {
    const s = blank();
    const corners = [cell(1, 2), cell(1, 6), cell(5, 2), cell(5, 6)];
    remove(s, [...row(1), ...row(5)].filter((i) => !corners.includes(i)), 9);
    const before = s.cands.slice();
    expect(xWing(s)).toBe(true);
    const expected = [0, 2, 3, 4, 6, 7, 8].flatMap((r) => [cell(r, 2), cell(r, 6)]).sort((a, b) => a - b);
    expect(changed(before, s)).toEqual(expected);
    for (const i of expected) expect(has(s, i, 9)).toBe(false);
  });
});

describe('expert techniques', () => {
  it('swordfish: a digit in three rows covered by three columns leaves the rest of those columns', () => {
    const s = blank();
    const keep = [cell(0, 1), cell(0, 5), cell(4, 5), cell(4, 8), cell(7, 1), cell(7, 8)];
    remove(s, [...row(0), ...row(4), ...row(7)].filter((i) => !keep.includes(i)), 8);
    expect(xWing(s)).toBe(false);
    const before = s.cands.slice();
    expect(swordfish(s)).toBe(true);
    const expected = [1, 2, 3, 5, 6, 8]
      .flatMap((r) => [cell(r, 1), cell(r, 5), cell(r, 8)])
      .sort((a, b) => a - b);
    expect(changed(before, s)).toEqual(expected);
  });

  it('xyWing: pivot {1,2} with pincers {1,3} and {2,3} removes 3 where both pincers see', () => {
    const s = blank();
    only(s, cell(0, 0), [1, 2]); // pivot
    only(s, cell(0, 5), [1, 3]); // pincer in the pivot's row
    only(s, cell(4, 0), [2, 3]); // pincer in the pivot's column
    const before = s.cands.slice();
    expect(xyWing(s)).toBe(true);
    expect(changed(before, s)).toEqual([cell(4, 5)]);
    expect(has(s, cell(4, 5), 3)).toBe(false);
  });

  it('xyzWing: pivot {1,2,3} with pincers {1,3} and {2,3} removes 3 where all three see', () => {
    const s = blank();
    only(s, cell(0, 0), [1, 2, 3]); // pivot
    only(s, cell(1, 1), [1, 3]); // pincer in the pivot's box
    only(s, cell(0, 5), [2, 3]); // pincer in the pivot's row
    expect(xyWing(s)).toBe(false);
    const before = s.cands.slice();
    expect(xyzWing(s)).toBe(true);
    expect(changed(before, s)).toEqual([cell(0, 1), cell(0, 2)]);
  });
});
