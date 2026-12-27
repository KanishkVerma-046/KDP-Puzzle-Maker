import { describe, expect, it } from 'vitest';
import { forEachSeed } from '../__tests__/helpers';
import { generateMaze } from './generate';
import { hexGrid, hexOnEdge, SIDE_BITS } from './grid';
import { bfs } from './solve';
import { toHexWallSegments } from './segments';
import { verifyMaze } from './verify';

const ALGORITHMS = ['backtracker', 'wilson', 'prim'] as const;

describe('hex grid', () => {
  it('has symmetric neighbours, up to six', () => {
    const grid = hexGrid(5, 6);
    let most = 0;
    for (let i = 0; i < grid.cellCount; i++) {
      most = Math.max(most, grid.neighbours(i).length);
      for (const { cell } of grid.neighbours(i)) expect(grid.neighbours(cell).some((l) => l.cell === i)).toBe(true);
    }
    expect(most).toBe(6);
  });
});

describe('hex mazes', () => {
  it('are perfect mazes with two openings on the outer edge, over many seeds', () => {
    forEachSeed(150, (seed) => {
      const maze = generateMaze({ cols: 5 + (seed % 9), rows: 5 + (seed % 7), algorithm: ALGORITHMS[seed % 3]!, endpoints: seed % 2 ? 'farthest' : 'corners', cellStyle: 'hex', seed });
      expect(verifyMaze(maze)).toEqual({ ok: true, problems: [] });
      const grid = hexGrid(maze.cols, maze.rows);
      const passages = maze.cells.reduce((n, walls, i) => n + grid.neighbours(i).filter((l) => !(walls & SIDE_BITS[l.side])).length, 0) / 2;
      expect(passages).toBe(grid.cellCount - 1);
      expect([...bfs(grid, maze.cells, maze.start).dist].every((d) => d >= 0)).toBe(true);
      expect(maze.start).not.toBe(maze.end);
      for (const { cell, face } of maze.openings) expect(hexOnEdge(grid, cell, face!)).toBe(true);
    });
  });

  it('draws each standing wall once, and the two openings as gaps', () => {
    const maze = generateMaze({ cols: 7, rows: 8, algorithm: 'wilson', cellStyle: 'hex', seed: 3 });
    const segments = toHexWallSegments(maze);
    const grid = hexGrid(7, 8);
    let edges = 0;
    for (let i = 0; i < grid.cellCount; i++) edges += 6 - grid.neighbours(i).length / 2;
    // every edge of the honeycomb, less one per passage and the two openings
    expect(segments).toHaveLength(edges - (grid.cellCount - 1) - 2);
    const keys = segments.map((s) => [s.x1 + s.x2, s.y1 + s.y2].map((v) => v.toFixed(6)).join());
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('is deterministic, is absent from square results, and refuses shapes and unknown styles', () => {
    const options = { cols: 12, rows: 14, algorithm: 'prim' as const, seed: 9 };
    expect(generateMaze({ ...options, cellStyle: 'hex' })).toEqual(generateMaze({ ...options, cellStyle: 'hex' }));
    expect(generateMaze(options).settings).not.toHaveProperty('cellStyle');
    expect(() => generateMaze({ ...options, cellStyle: 'hex', shape: 'heart' })).toThrow(/hexagon/i);
    expect(() => generateMaze({ ...options, cellStyle: 'round' as 'hex' })).toThrow(/cell style/i);
  });

  it('reports damage', () => {
    const maze = generateMaze({ cols: 6, rows: 6, algorithm: 'backtracker', cellStyle: 'hex', seed: 1 });
    expect(verifyMaze({ ...maze, cells: maze.cells.map((w, i) => (i === 14 ? 0 : w)) }).ok).toBe(false);
    expect(verifyMaze({ ...maze, settings: { ...maze.settings, shape: 'heart' } }).ok).toBe(false);
    expect(verifyMaze({ ...maze, solutionPath: maze.solutionPath.slice(1) }).ok).toBe(false);
  });
});
