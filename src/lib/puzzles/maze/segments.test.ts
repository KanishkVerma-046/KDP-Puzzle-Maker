import { describe, expect, it } from 'vitest';
import { forEachSeed } from '../__tests__/helpers';
import { generateMaze } from './generate';
import { mazeGrid, outerSides, WALL } from './grid';
import { toWallSegments, type WallSegment } from './segments';
import type { MazeAlgorithm, MazeResult, Side } from './types';

const ALGORITHMS: readonly MazeAlgorithm[] = ['backtracker', 'wilson', 'prim'];

/** The unit edge on `side` of cell (x, y): "x,y,h" runs (x,y)→(x+1,y), "x,y,v" (x,y)→(x,y+1). */
function edgeOf(x: number, y: number, side: Side): string {
  return { N: `${x},${y},h`, S: `${x},${y + 1},h`, W: `${x},${y},v`, E: `${x + 1},${y},v` }[side];
}

/** Every wall edge in the cell bitmasks, each once. */
function rawEdges(maze: MazeResult): Set<string> {
  const edges = new Set<string>();
  maze.cells.forEach((walls, i) => {
    for (const side of ['N', 'E', 'S', 'W'] as const) {
      if (walls & WALL[side]) edges.add(edgeOf(i % maze.cols, Math.floor(i / maze.cols), side));
    }
  });
  return edges;
}

/** Splits merged segments back into unit edges (duplicates kept, so they can be caught). */
function unitEdges(segments: readonly WallSegment[]): string[] {
  const edges: string[] = [];
  for (const { x1, y1, x2, y2 } of segments) {
    if (y1 === y2) {
      expect(x2).toBeGreaterThan(x1);
      for (let x = x1; x < x2; x++) edges.push(`${x},${y1},h`);
    } else {
      expect(x1).toBe(x2);
      expect(y2).toBeGreaterThan(y1);
      for (let y = y1; y < y2; y++) edges.push(`${x1},${y},v`);
    }
  }
  return edges;
}

describe('toWallSegments()', () => {
  it('covers exactly the wall edges, each once, on small mazes', () => {
    for (const algorithm of ALGORITHMS) {
      forEachSeed(20, (seed) => {
        const maze = generateMaze({ cols: 2 + (seed % 7), rows: 2 + (seed % 5), algorithm, seed });
        const edges = unitEdges(toWallSegments(maze));
        expect(edges.length, 'no edge drawn twice').toBe(new Set(edges).size);
        expect(new Set(edges)).toEqual(rawEdges(maze));
      });
    }
  });

  it('merges collinear walls into fewer segments than wall edges', () => {
    for (const algorithm of ALGORITHMS) {
      const maze = generateMaze({ cols: 30, rows: 40, algorithm, seed: 7 });
      const segments = toWallSegments(maze);
      const raw = rawEdges(maze).size;
      expect(segments.length).toBeLessThan(raw * 0.8);
      console.log(`maze ${algorithm} 30×40 segments: ${segments.length} (from ${raw} wall edges)`);
    }
  });

  it('leaves real gaps at the openings and draws every other outer edge', () => {
    for (const endpoints of ['corners', 'farthest'] as const) {
      const maze = generateMaze({ cols: 12, rows: 9, algorithm: 'wilson', seed: 3, endpoints });
      const edges = new Set(unitEdges(toWallSegments(maze)));
      for (const { cell, side } of maze.openings) {
        const edge = edgeOf(cell % maze.cols, Math.floor(cell / maze.cols), side);
        expect(edges.has(edge), `opening ${side} of cell ${cell}`).toBe(false);
      }
      const g = mazeGrid(maze.cols, maze.rows);
      const outer: string[] = [];
      for (let i = 0; i < g.cellCount; i++) {
        for (const side of outerSides(g, i)) {
          outer.push(edgeOf(i % maze.cols, Math.floor(i / maze.cols), side));
        }
      }
      expect(outer.filter((e) => edges.has(e)).length).toBe(outer.length - 2);
    }
  });

  it('lists horizontal segments by row then x, then vertical ones by column then y', () => {
    const maze = generateMaze({ cols: 6, rows: 5, algorithm: 'prim', seed: 11 });
    const segments = toWallSegments(maze);
    const horizontal = segments.filter((s) => s.y1 === s.y2);
    const vertical = segments.filter((s) => s.x1 === s.x2);
    expect(segments).toEqual([...horizontal, ...vertical]);
    const hKeys = horizontal.map((s) => s.y1 * 1000 + s.x1);
    const vKeys = vertical.map((s) => s.x1 * 1000 + s.y1);
    expect(hKeys).toEqual([...hKeys].sort((a, b) => a - b));
    expect(vKeys).toEqual([...vKeys].sort((a, b) => a - b));
  });
});
