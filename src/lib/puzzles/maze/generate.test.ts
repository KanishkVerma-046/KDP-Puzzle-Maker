import { describe, expect, it } from 'vitest';
import { expectDeterministic, forEachSeed } from '../__tests__/helpers';
import { generateMaze, MAX_MAZE_SIZE, MAZE_OUTPUT_VERSION, MIN_MAZE_SIZE } from './generate';
import { mazeGrid, outerSides, passages, WALL } from './grid';
import { mazePresets, type MazeDifficulty } from './presets';
import type { MazeAlgorithm, MazeResult } from './types';
import { verifyMaze } from './verify';

const ALGORITHMS: readonly MazeAlgorithm[] = ['backtracker', 'wilson', 'prim'];

/** [cols, rows]: tiny, thin, non-square, typical and the largest size. */
const SIZES: readonly (readonly [number, number])[] = [
  [2, 2],
  [2, 9],
  [9, 2],
  [5, 5],
  [13, 8],
  [17, 23],
  [30, 40],
  [100, 100],
];

/** Generous time budgets (ms); only far-off performance fails. */
const BUDGET = { average30x40: 50, single100x100: 1_500 };

/** Distances from `from` over open passages (independent BFS for the tests). */
function distances(maze: MazeResult, from: number): number[] {
  const g = mazeGrid(maze.cols, maze.rows);
  const dist = new Array<number>(g.cellCount).fill(-1);
  dist[from] = 0;
  const queue = [from];
  for (let q = 0; q < queue.length; q++) {
    for (const { cell } of passages(g, maze.cells, queue[q])) {
      if (dist[cell] === -1) {
        dist[cell] = dist[queue[q]] + 1;
        queue.push(cell);
      }
    }
  }
  return dist;
}

const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

describe('generateMaze()', () => {
  describe.each(ALGORITHMS)('%s', (algorithm) => {
    it('makes 300 valid perfect mazes across sizes', { timeout: 60_000 }, () => {
      forEachSeed(300, (seed) => {
        const [cols, rows] = SIZES[seed % SIZES.length];
        const endpoints = seed % 2 === 0 ? 'corners' : 'farthest';
        const maze = generateMaze({ cols, rows, algorithm, seed, endpoints });
        expect(verifyMaze(maze)).toEqual({ ok: true, problems: [] });
        expect(maze.cells).toHaveLength(cols * rows);
        // Spanning tree, checked independently: every cell reachable, cells − 1 passages.
        expect(distances(maze, 0).every((d) => d >= 0)).toBe(true);
        const g = mazeGrid(cols, rows);
        let open = 0;
        for (let i = 0; i < g.cellCount; i++) open += passages(g, maze.cells, i).length;
        expect(open / 2).toBe(cols * rows - 1);
      });
    });
  });

  describe('endpoints', () => {
    it("'corners' opens the top wall of the top-left cell and the bottom wall of the bottom-right", () => {
      const maze = generateMaze({ cols: 7, rows: 5, algorithm: 'prim', seed: 1 });
      expect(maze.settings.endpoints).toBe('corners');
      expect(maze.start).toBe(0);
      expect(maze.end).toBe(34);
      expect(maze.openings).toEqual([
        { cell: 0, side: 'N' },
        { cell: 34, side: 'S' },
      ]);
      expect(maze.cells[0] & WALL.N).toBe(0);
      expect(maze.cells[34] & WALL.S).toBe(0);
    });

    it("'farthest' ends at the boundary cell farthest from the start", () => {
      forEachSeed(30, (seed) => {
        const [cols, rows] = SIZES[seed % 7];
        const maze = generateMaze({ cols, rows, algorithm: ALGORITHMS[seed % 3], seed, endpoints: 'farthest' });
        expect(maze.start).toBe(0);
        expect(maze.openings[0]).toEqual({ cell: 0, side: 'N' });
        const dist = distances(maze, 0);
        const g = mazeGrid(cols, rows);
        const boundary = dist.flatMap((d, i) => (outerSides(g, i).length > 0 && i !== 0 ? [d] : []));
        expect(dist[maze.end]).toBe(Math.max(...boundary));
        const { cell, side } = maze.openings[1];
        expect(cell).toBe(maze.end);
        expect(outerSides(g, cell)).toContain(side);
        expect(maze.cells[cell] & WALL[side]).toBe(0);
      });
    });

    it("'farthest' carves the same maze as 'corners', with a solution at least as long", () => {
      const closeEnd = (m: MazeResult) =>
        m.cells.map((w, i) => (i === m.end ? w | WALL[m.openings[1].side] : w));
      forEachSeed(20, (seed) => {
        const options = { cols: 20, rows: 25, algorithm: 'wilson' as const, seed };
        const corners = generateMaze(options);
        const farthest = generateMaze({ ...options, endpoints: 'farthest' });
        expect(closeEnd(farthest)).toEqual(closeEnd(corners));
        expect(farthest.metrics.solutionLength).toBeGreaterThanOrEqual(corners.metrics.solutionLength);
      });
    });
  });

  describe('solution and metrics', () => {
    it('solutionPath runs from start to end through open passages', () => {
      const maze = generateMaze({ cols: 15, rows: 10, algorithm: 'backtracker', seed: 5 });
      const { solutionPath: path } = maze;
      expect(path[0]).toBe(maze.start);
      expect(path.at(-1)).toBe(maze.end);
      expect(path.length).toBe(distances(maze, maze.start)[maze.end] + 1);
      expect(maze.metrics.solutionLength).toBe(path.length);
    });

    it('counts dead ends and turns', () => {
      forEachSeed(20, (seed) => {
        const maze = generateMaze({ cols: 12, rows: 9, algorithm: ALGORITHMS[seed % 3], seed });
        const g = mazeGrid(maze.cols, maze.rows);
        const deadEnds = maze.cells.filter(
          (_, i) => i !== maze.start && i !== maze.end && passages(g, maze.cells, i).length === 1,
        ).length;
        expect(maze.metrics.deadEnds).toBe(deadEnds);
        const path = maze.solutionPath;
        let turns = 0;
        for (let k = 2; k < path.length; k++) {
          if (path[k] - path[k - 1] !== path[k - 1] - path[k - 2]) turns++;
        }
        expect(maze.metrics.turns).toBe(turns);
        const junctions = path.filter(
          (c) => passages(g, maze.cells, c).length >= 3,
        ).length;
        expect(maze.metrics.junctions).toBe(junctions);
        expect(maze.metrics.score).toBe(path.length + turns + 3 * junctions);
      });
    });

    it('reports dead-end ratio and solution length per algorithm (30×40, 100 seeds)', () => {
      const lines: string[] = [];
      for (const algorithm of ALGORITHMS) {
        const deadEnd: number[] = [];
        const length: number[] = [];
        const turns: number[] = [];
        const junctions: number[] = [];
        const score: number[] = [];
        forEachSeed(100, (seed) => {
          const { metrics } = generateMaze({ cols: 30, rows: 40, algorithm, seed });
          deadEnd.push(metrics.deadEnds / 1200);
          length.push(metrics.solutionLength);
          turns.push(metrics.turns);
          junctions.push(metrics.junctions);
          score.push(metrics.score);
        });
        lines.push(
          `maze ${algorithm} 30×40: dead ends ${(100 * mean(deadEnd)).toFixed(1)}% of cells, ` +
            `solution ${mean(length).toFixed(0)} cells (${Math.min(...length)}–${Math.max(...length)}), ` +
            `turns ${mean(turns).toFixed(0)}, junctions ${mean(junctions).toFixed(0)}, ` +
            `score ${mean(score).toFixed(0)}`,
        );
      }
      console.log(lines.join('\n'));
    });
  });

  describe('performance', () => {
    it.each(ALGORITHMS)('%s: 100 mazes at 30×40 and one at 100×100', (algorithm) => {
      const times: number[] = [];
      forEachSeed(100, (seed) => {
        const started = performance.now();
        generateMaze({ cols: 30, rows: 40, algorithm, seed });
        times.push(performance.now() - started);
      });
      const started = performance.now();
      generateMaze({ cols: 100, rows: 100, algorithm, seed: 1 });
      const big = performance.now() - started;
      console.log(
        `maze ${algorithm}: 30×40 average ${mean(times).toFixed(2)} ms ` +
          `(worst ${Math.max(...times).toFixed(1)} ms), 100×100 ${big.toFixed(1)} ms`,
      );
      expect(mean(times)).toBeLessThan(BUDGET.average30x40);
      expect(big).toBeLessThan(BUDGET.single100x100);
    });
  });

  it('matches the golden mazes', () => {
    // GOLDEN VALUES. Do not edit to make a failing test pass: sellers regenerate books
    // from seeds, so any change here changes mazes that are already published. An
    // intended change bumps MAZE_OUTPUT_VERSION and gets a CHANGELOG.md entry.
    // (Before the first public launch, golden values may be updated.)
    const golden: Record<MazeAlgorithm, string> = {
      backtracker: 'a951795386bc5692a94153aaac7abaaea956aac3c6d546d2',
      wilson: 'ad13bbd3a96c0452ac79017ac3d6ac7ad07947d2d456d552',
      prim: '83d15117aabe9683ec412d6ab952a95282baeebaec6ed542',
    };
    for (const algorithm of ALGORITHMS) {
      const maze = generateMaze({ cols: 8, rows: 6, algorithm, seed: `golden-${algorithm}` });
      // One hex digit per cell's wall bitmask, row-major.
      expect(maze.cells.map((w) => w.toString(16)).join(''), algorithm).toBe(golden[algorithm]);
    }
  });

  it('is deterministic for number and string seeds', () => {
    for (const algorithm of ALGORITHMS) {
      expectDeterministic((seed) => generateMaze({ cols: 20, rows: 15, algorithm, seed }), 42);
      expectDeterministic(
        () => generateMaze({ cols: 20, rows: 15, algorithm, seed: 'my-book/maze-7', endpoints: 'farthest' }),
        0,
      );
    }
  });

  it('gives different mazes for different seeds and algorithms', () => {
    const a = generateMaze({ cols: 10, rows: 10, algorithm: 'wilson', seed: 1 });
    expect(generateMaze({ cols: 10, rows: 10, algorithm: 'wilson', seed: 2 }).cells).not.toEqual(a.cells);
    expect(generateMaze({ cols: 10, rows: 10, algorithm: 'wilson', seed: '1' }).cells).not.toEqual(a.cells);
    expect(generateMaze({ cols: 10, rows: 10, algorithm: 'prim', seed: 1 }).cells).not.toEqual(a.cells);
  });

  it('returns the seed, resolved settings and output version', () => {
    const maze = generateMaze({ cols: 4, rows: 3, algorithm: 'prim', seed: 'abc' });
    expect(maze.seed).toBe('abc');
    expect(maze.settings).toEqual({ cols: 4, rows: 3, algorithm: 'prim', endpoints: 'corners' });
    expect(maze.outputVersion).toBe(MAZE_OUTPUT_VERSION);
    expect(MAZE_OUTPUT_VERSION).toBe(1);
  });

  it('regenerates the same maze from the returned seed and settings', () => {
    const first = generateMaze({ cols: 25, rows: 18, algorithm: 'wilson', seed: 'regen', endpoints: 'farthest' });
    expect(generateMaze({ ...first.settings, seed: first.seed })).toEqual(first);
  });

  describe('validation', () => {
    it('accepts 2 to 100 in each direction', () => {
      expect(MIN_MAZE_SIZE).toBe(2);
      expect(MAX_MAZE_SIZE).toBe(100);
      expect(() => generateMaze({ cols: 2, rows: 100, algorithm: 'prim', seed: 1 })).not.toThrow();
    });

    it('rejects sizes outside the limits', () => {
      for (const [cols, rows] of [[1, 5], [5, 1], [101, 5], [5, 101], [0, 0], [-3, 5], [2.5, 5], [Number.NaN, 5]]) {
        expect(() => generateMaze({ cols, rows, algorithm: 'wilson', seed: 1 }), `${cols}×${rows}`).toThrow(
          /(cols|rows) must be a whole number from 2 to 100/,
        );
      }
    });

    it('rejects an unknown algorithm or endpoints rule', () => {
      // @ts-expect-error: testing a bad value from untyped callers
      expect(() => generateMaze({ cols: 5, rows: 5, algorithm: 'kruskal', seed: 1 })).toThrow(/"kruskal"/);
      // @ts-expect-error: testing a bad value from untyped callers
      expect(() => generateMaze({ cols: 5, rows: 5, algorithm: 'prim', seed: 1, endpoints: 'random' })).toThrow(
        /"random"/,
      );
    });
  });
});

describe('mazePresets', () => {
  const LEVELS: readonly MazeDifficulty[] = ['easy', 'medium', 'hard'];

  it('makes valid mazes at both ends of each size range', () => {
    for (const level of LEVELS) {
      const { cols, rows, algorithm, endpoints } = mazePresets[level];
      for (const [c, r] of [[cols.min, rows.min], [cols.max, rows.max]]) {
        const maze = generateMaze({ cols: c, rows: r, algorithm, endpoints, seed: level });
        expect(verifyMaze(maze).ok, `${level} ${c}×${r}`).toBe(true);
      }
    }
  });

  it('gets denser and harder from easy to hard', () => {
    const { easy, medium, hard } = mazePresets;
    expect(easy.algorithm).toBe('backtracker');
    expect(easy.endpoints).toBe('corners');
    expect(['wilson', 'prim']).toContain(hard.algorithm);
    expect(hard.endpoints).toBe('farthest');
    // Ranges climb at both ends. Medium and hard overlap: small trims can't fit a denser
    // hard maze at 0.15 in (a side exit needs room for its marker), so there hard differs
    // by its farthest exit; on larger trims it is also denser.
    for (const [a, b] of [
      [easy, medium],
      [medium, hard],
    ] as const) {
      expect(a.cols.min).toBeLessThan(b.cols.min);
      expect(a.cols.max).toBeLessThan(b.cols.max);
      expect(a.rows.min).toBeLessThan(b.rows.min);
      expect(a.rows.max).toBeLessThan(b.rows.max);
    }
    expect(easy.cols.max).toBeLessThan(medium.cols.min + 1);
    expect(easy.minCellSizeIn).toBeGreaterThan(hard.minCellSizeIn);
    for (const level of LEVELS) {
      const p = mazePresets[level];
      expect(p.cols.min).toBeGreaterThanOrEqual(MIN_MAZE_SIZE);
      expect(p.rows.max).toBeLessThanOrEqual(MAX_MAZE_SIZE);
    }
  });
});
