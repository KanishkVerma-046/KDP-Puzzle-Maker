import { describe, expect, it } from 'vitest';
import { SHAPE_IDS, shapeMask } from '../wordsearch/shapes';
import { expectDeterministic, forEachSeed } from '../__tests__/helpers';
import { generateMaze } from './generate';
import { toWallSegments } from './segments';
import { MAZE_SHAPE_MAX_STRETCH, MAZE_SHAPE_MIN, mazeMask, mazeShapeProblem } from './shape';
import { WALL } from './grid';
import type { MazeResult } from './types';
import { verifyMaze } from './verify';

const ALGORITHMS = ['backtracker', 'wilson', 'prim'] as const;
const STEPS = [
  ['N', 0, -1],
  ['E', 1, 0],
  ['S', 0, 1],
  ['W', -1, 0],
] as const;

/** Cells reachable from `from` through open walls, by coordinates (independent of the engine's grid). */
function reach(cells: readonly number[], cols: number, rows: number, inside: readonly boolean[], from: number) {
  const seen = new Set([from]);
  let passages = 0;
  for (const cell of seen) {
    const x = cell % cols;
    const y = Math.floor(cell / cols);
    for (const [side, dx, dy] of STEPS) {
      const [nx, ny] = [x + dx, y + dy];
      if (cells[cell]! & WALL[side] || nx < 0 || ny < 0 || nx >= cols || ny >= rows || !inside[ny * cols + nx]) continue;
      passages++;
      seen.add(ny * cols + nx);
    }
  }
  return { size: seen.size, passages: passages / 2 };
}

const sizes = (min: number): [number, number][] => [
  [min, min],
  [min + 2, Math.floor((min + 2) * MAZE_SHAPE_MAX_STRETCH)],
  [21, 27],
  [33, 22],
];

describe('mazeMask()', () => {
  it('is one connected piece that touches all four edges, at offered sizes', () => {
    for (const shape of SHAPE_IDS) {
      const min = MAZE_SHAPE_MIN[shape];
      // Every size near the smallest, then a sample up to the engine's largest.
      const sides = [...Array.from({ length: 21 - min }, (_, i) => min + i), 23, 28, 35, 44, 57, 100];
      for (const cols of sides) {
        for (const rows of sides) {
          if (mazeShapeProblem(shape, cols, rows)) continue;
          const mask = mazeMask(shape, cols, rows);
          const open = new Array<number>(cols * rows).fill(0);
          const from = mask.indexOf(true);
          const count = mask.filter(Boolean).length;
          const at = `${shape} ${cols}×${rows}`;
          expect(reach(open, cols, rows, mask, from).size, at).toBe(count);
          const rowsUsed = mask.map((v, i) => (v ? Math.floor(i / cols) : -1)).filter((r) => r >= 0);
          const colsUsed = mask.map((v, i) => (v ? i % cols : -1)).filter((c) => c >= 0);
          expect([Math.min(...rowsUsed), Math.max(...rowsUsed), Math.min(...colsUsed), Math.max(...colsUsed)], at).toEqual([0, rows - 1, 0, cols - 1]);
          // Neither the whole rectangle nor a sliver of it.
          expect(count / (cols * rows), at).toBeGreaterThan(0.3);
          expect(count, at).toBeLessThan(cols * rows);
          // A heart keeps its notch: the middle of the top row is empty.
          if (shape === 'heart') expect(mask[Math.floor((cols - 1) / 2)]! && mask[Math.ceil((cols - 1) / 2)]!, at).toBe(false);
        }
      }
    }
  }, 30_000);

  it('matches the word search shape on a square', () => {
    for (const shape of SHAPE_IDS) expect(mazeMask(shape, 17, 17)).toEqual(shapeMask(shape, 17).flat());
  });

  it('refuses a size too small or too stretched to show the shape', () => {
    expect(mazeShapeProblem('heart', 9, 12)).toBe('small');
    expect(mazeShapeProblem('heart', 11, 17)).toBe('stretched');
    expect(mazeShapeProblem('heart', 17, 11)).toBe('stretched');
    expect(mazeShapeProblem('heart', 11, 16)).toBeNull();
    expect(() => generateMaze({ cols: 8, rows: 8, algorithm: 'prim', seed: 1, shape: 'star' })).toThrow(/star/);
    expect(() => generateMaze({ cols: 20, rows: 20, algorithm: 'prim', seed: 1, shape: 'blob' as never })).toThrow(/blob/);
  });
});

/** Every property a shaped maze must have, checked from the cells alone. */
function check(maze: MazeResult, shape: (typeof SHAPE_IDS)[number]) {
  const { cols, rows, cells, openings, solutionPath } = maze;
  const inside = mazeMask(shape, cols, rows);
  const count = inside.filter(Boolean).length;
  expect(verifyMaze(maze)).toEqual({ ok: true, problems: [] });
  expect(cells.every((w, i) => inside[i] || w === 0)).toBe(true);
  // Every cell reachable and cells − 1 passages: exactly one path between any two.
  expect(reach(cells, cols, rows, inside, maze.start)).toEqual({ size: count, passages: count - 1 });
  // Two openings, each on the outline and on the edge of the page area.
  expect(openings).toHaveLength(2);
  for (const { cell, side } of openings) {
    expect(inside[cell]).toBe(true);
    const x = cell % cols;
    const y = Math.floor(cell / cols);
    expect({ N: y === 0, S: y === rows - 1, W: x === 0, E: x === cols - 1 }[side]).toBe(true);
    expect(cells[cell]! & WALL[side]).toBe(0);
  }
  // The outline is closed everywhere else.
  let open = 0;
  for (let i = 0; i < cells.length; i++) {
    if (!inside[i]) continue;
    for (const [side, dx, dy] of STEPS) {
      const [nx, ny] = [(i % cols) + dx, Math.floor(i / cols) + dy];
      const out = nx < 0 || ny < 0 || nx >= cols || ny >= rows || !inside[ny * cols + nx];
      if (out && !(cells[i]! & WALL[side])) open++;
    }
  }
  expect(open).toBe(2);
  expect([solutionPath[0], solutionPath.at(-1)]).toEqual([openings[0].cell, openings[1].cell]);
  expect(new Set(solutionPath).size).toBe(solutionPath.length);
  expect(toWallSegments(maze).length).toBeGreaterThan(0);
}

describe.each(SHAPE_IDS)('a %s maze', (shape) => {
  it('is a perfect maze with its Start and Finish on the outline, over many seeds', () => {
    const list = sizes(MAZE_SHAPE_MIN[shape]);
    forEachSeed(96, (seed) => {
      const [cols, rows] = list[seed % list.length]!;
      const algorithm = ALGORITHMS[seed % 3]!;
      const endpoints = seed % 2 === 0 ? 'corners' : 'farthest';
      check(generateMaze({ cols, rows, algorithm, seed, endpoints, shape }), shape);
    });
  }, 30_000);

  it('is deterministic and keeps its shape in the settings', () => {
    const options = { cols: 16, rows: 20, algorithm: 'wilson', seed: 7, shape } as const;
    expectDeterministic((seed) => generateMaze({ ...options, seed }), 7);
    const maze = generateMaze(options);
    expect(maze.settings.shape).toBe(shape);
    expect(generateMaze({ ...maze.settings, seed: maze.seed })).toEqual(maze);
  });
});

describe('a rectangular maze', () => {
  it('has no shape in its settings', () => {
    expect('shape' in generateMaze({ cols: 12, rows: 14, algorithm: 'prim', seed: 3 }).settings).toBe(false);
    expect('shape' in generateMaze({ cols: 12, rows: 14, algorithm: 'prim', seed: 3, shape: undefined }).settings).toBe(false);
  });

  it('fails the check if its settings claim a shape it does not have', () => {
    const maze = generateMaze({ cols: 14, rows: 14, algorithm: 'prim', seed: 3 });
    expect(verifyMaze({ ...maze, settings: { ...maze.settings, shape: 'heart' } }).ok).toBe(false);
  });
});
