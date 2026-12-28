import { describe, expect, it } from 'vitest';
import { circleGrid, ringCounts } from './circle';
import { generateMaze } from './generate';
import { bfs } from './solve';
import { toCircleWalls } from './segments';
import { verifyMaze } from './verify';

const maze = (rings: number, seed: number, patch: object = {}) =>
  generateMaze({ cols: rings, rows: rings, algorithm: 'wilson', cellStyle: 'circle', seed, ...patch });

describe('ring geometry', () => {
  it('subdivides outward, keeping every passage at least one ring wide and under two', () => {
    const counts = ringCounts(100);
    expect(counts.slice(0, 5)).toEqual([1, 6, 12, 12, 24]);
    for (let ring = 1; ring < 100; ring++) {
      const chord = 2 * ring * Math.sin(Math.PI / counts[ring]!);
      expect(chord).toBeGreaterThanOrEqual(1 - 1e-9);
      expect((2 * Math.PI * ring) / counts[ring]!).toBeLessThan(2.1);
      if (ring > 1) expect([1, 2]).toContain(counts[ring]! / counts[ring - 1]!);
    }
  });

  it('has neighbours that agree both ways', () => {
    const grid = circleGrid(9);
    for (let i = 0; i < grid.cellCount; i++) {
      for (const link of grid.neighbours(i)) {
        expect(grid.neighbours(link.cell).find((l) => l.cell === i)).toMatchObject({ side: link.back, back: link.side });
      }
    }
  });
});

describe('circular mazes', () => {
  it('are perfect mazes with one solution, for every algorithm and Finish rule', () => {
    for (let seed = 0; seed < 120; seed++) {
      const algorithm = (['backtracker', 'wilson', 'prim'] as const)[seed % 3]!;
      const endpoints = seed % 2 ? 'farthest' : 'corners';
      const rings = 2 + (seed % 11);
      const m = maze(rings, seed, { algorithm, endpoints });
      expect(verifyMaze(m), `${seed}`).toEqual({ ok: true, problems: [] });
      const grid = circleGrid(rings);
      expect(m.cells.length).toBe(grid.cellCount);
      expect(bfs(grid, m.cells, m.start).dist.every((d) => d >= 0)).toBe(true);
      const open = m.cells.reduce((n, walls, i) => n + grid.neighbours(i).filter((l) => !(walls & l.bit)).length, 0);
      expect(open / 2).toBe(grid.cellCount - 1);
      expect(m.openings.map((o) => o.rim)).toEqual([true, true]);
      expect(m.openings[0].side).toBe('N');
      expect(m.start).not.toBe(m.end);
    }
  });

  it('repeat exactly for a seed, and are told apart from a broken one', () => {
    const m = maze(7, 5);
    expect(maze(7, 5)).toEqual(m);
    expect(maze(7, 6).cells).not.toEqual(m.cells);
    const broken = { ...m, cells: m.cells.map((w, i) => (i === 0 ? 0 : w)) };
    expect(verifyMaze(broken).ok).toBe(false);
  });

  it('draw each standing wall once, with gaps only at the two openings', () => {
    for (let seed = 0; seed < 30; seed++) {
      const m = maze(8, seed, { endpoints: 'farthest' });
      const { arcs, lines } = toCircleWalls(m);
      const outer = arcs.filter((a) => a.r === 8).reduce((sum, a) => sum + a.to - a.from, 0);
      const sector = (2 * Math.PI) / ringCounts(8)[7]!;
      expect(outer).toBeCloseTo(2 * Math.PI - 2 * sector);
      for (const l of lines) expect(l.to).toBeGreaterThan(l.from);
    }
  });

  it('are refused with a shape, or a size that isn’t a number of rings', () => {
    expect(() => maze(9, 1, { shape: 'heart' })).toThrow(/shape/);
    expect(() => maze(9, 1, { cols: 8 })).toThrow(/rings/);
  });
});
