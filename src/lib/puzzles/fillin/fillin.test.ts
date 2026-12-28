import { describe, expect, it } from 'vitest';
import { expectDeterministic, forEachSeed } from '../__tests__/helpers';
import { countFillins, FILLIN_OUTPUT_VERSION, FILLIN_SIZES, FILLIN_SPECS, generateFillin, verifyFillin, type FillinResult, type FillinSpace } from './index';

const across = (row: number, col: number, length: number): FillinSpace => ({ row, col, direction: 'across', length });
const down = (row: number, col: number, length: number): FillinSpace => ({ row, col, direction: 'down', length });

describe('countFillins', () => {
  // Two across numbers hung on one down number.
  const comb = [across(0, 0, 3), down(0, 0, 4), across(2, 0, 3)];

  it('finds the only way', () => {
    expect(countFillins(comb, ['123', '1456', '567'])).toEqual({ count: 1, complete: true, first: ['123', '1456', '567'] });
  });

  it('counts a second way, up to the limit', () => {
    // A ring always fits again with across and down swapped.
    const ring = [across(0, 0, 3), across(2, 0, 3), down(0, 0, 3), down(0, 2, 3)];
    expect(countFillins(ring, ['123', '789', '147', '369']).count).toBe(2);
  });

  it('counts none when the numbers don’t fit', () => {
    expect(countFillins(comb, ['123', '1456', '967']).count).toBe(0);
    expect(countFillins(comb, ['123', '1456']).count).toBe(0);
  });

  it('says when it gives up', () => {
    expect(countFillins([across(0, 0, 3), across(2, 0, 3)], ['123', '456'], { maxNodes: 1 }).complete).toBe(false);
  });
});

describe('generateFillin', () => {
  it('makes a connected grid whose numbers fit exactly one way, at every size', () => {
    for (const size of FILLIN_SIZES) {
      forEachSeed(4, (seed) => {
        const puzzle = generateFillin({ size, seed });
        expect(verifyFillin(puzzle)).toEqual({ ok: true, problems: [] });
        expect(puzzle.entries.length).toBeGreaterThanOrEqual(FILLIN_SPECS[size].minNumbers);
        expect(puzzle.entries.length).toBeLessThanOrEqual(FILLIN_SPECS[size].maxNumbers);
        // The starting place: only one number is the longest.
        expect(puzzle.entries.filter((e) => e.length === FILLIN_SPECS[size].maxLength)).toHaveLength(1);
      });
    }
  });

  it('is deterministic and records its settings', () => {
    expectDeterministic((seed) => generateFillin({ seed }), 7);
    const puzzle = generateFillin({ seed: 7 });
    expect(puzzle).toMatchObject({ seed: 7, settings: { size: 13 }, outputVersion: FILLIN_OUTPUT_VERSION });
    expect(generateFillin({ ...puzzle.settings, seed: puzzle.seed })).toEqual(puzzle);
  });

  it('refuses a size it doesn’t make', () => {
    expect(() => generateFillin({ size: 10, seed: 1 })).toThrow('9, 11, 13, 15, 17 cells across, not 10');
  });

  // Golden output, outputVersion 1: never edit to make this pass.
  it('gives the same puzzle for a seed', () => {
    expect(generateFillin({ size: 9, seed: 2026 }).rows).toMatchInlineSnapshot(`
      [
        "..473...9",
        "123.57899",
        "..500.5.0",
        "655..538.",
        "....2..7.",
        "...982497",
        "5.3.3..4.",
        "52464....",
        "3.1......",
      ]
    `);
  });
});

describe('verifyFillin', () => {
  const puzzle = generateFillin({ size: 9, seed: 3 });
  const edit = (change: (p: FillinResult) => void) => {
    const copy = structuredClone(puzzle);
    change(copy);
    return verifyFillin(copy);
  };

  it('finds a changed digit, a repeated number, a missing space and a split grid', () => {
    expect(edit((p) => (p.entries[0]!.number = p.entries[0]!.number.replace(/.$/, (d) => String((Number(d) + 1) % 10)))).ok).toBe(false);
    expect(edit((p) => (p.entries[1] = structuredClone(p.entries[0]!))).ok).toBe(false);
    expect(edit((p) => p.entries.pop()).ok).toBe(false);
    expect(edit((p) => (p.rows = p.rows.slice(1))).problems).toEqual(['The grid is the wrong shape.']);
    expect(verifyFillin({} as FillinResult).ok).toBe(false);
  });

  it('finds a second solution', () => {
    const two: FillinResult = {
      rows: ['123......', '.........', '456......', ...Array<string>(6).fill('.........')],
      entries: [
        { ...across(0, 0, 3), number: '123' },
        { ...across(2, 0, 3), number: '456' },
      ],
      seed: 1,
      settings: { size: 9 },
      outputVersion: 1,
    };
    expect(verifyFillin(two).problems).toContain('The numbers fit the grid in more than one way.');
  });
});
