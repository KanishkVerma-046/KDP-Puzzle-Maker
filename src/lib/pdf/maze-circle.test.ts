import { describe, expect, it } from 'vitest';
import { inToPt } from '@lib/kdp';
import { generateMaze } from '@lib/puzzles';
import { fitMaze, fitMazeThumbnail, mazeDrawing, mazeSpec } from './maze';
import type { PathCommand, Point } from './surface';

const BOX = { x: 40, y: 40, width: 530, height: 700 };

/** A path's points, Béziers sampled: one polyline per move. */
function trace(commands: readonly PathCommand[]): Point[][] {
  const lines: Point[][] = [];
  for (const c of commands) {
    if (c.op === 'M') lines.push([c]);
    else if (c.op === 'L') lines.at(-1)!.push(c);
    else if (c.op === 'C') {
      const line = lines.at(-1)!;
      const a = line.at(-1)!;
      for (let k = 1; k <= 24; k++) {
        const t = k / 24;
        const u = 1 - t;
        line.push({
          x: u * u * u * a.x + 3 * u * u * t * c.x1 + 3 * u * t * t * c.x2 + t * t * t * c.x,
          y: u * u * u * a.y + 3 * u * u * t * c.y1 + 3 * u * t * t * c.y2 + t * t * t * c.y,
        });
      }
    }
  }
  return lines;
}

/** Every point of a polyline, at most 1 pt apart. */
const dense = (line: readonly Point[]) =>
  line.slice(1).flatMap((b, i) => {
    const a = line[i]!;
    const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)) + 1;
    return Array.from({ length: n + 1 }, (_, k) => ({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n }));
  });

const distance = (p: Point, a: Point, b: Point) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
};

describe('circular maze layout', () => {
  it('keeps every ring at least the minimum, refuses below it, and reports the most rings that fit', () => {
    for (const minCellSizeIn of [0.15, 0.4]) {
      const fits = (rings: number) => fitMaze(BOX, { cols: rings, rows: rings, endpoints: 'corners', cellStyle: 'circle', mode: 'puzzle', minCellSizeIn });
      const probe = fits(100);
      expect(probe.ok).toBe(false);
      const { rows } = probe.largest!;
      const fit = fits(rows);
      expect(fit.ok && fit.layout.cell).toBeGreaterThanOrEqual(inToPt(minCellSizeIn) - 1e-9);
      expect(fits(rows + 1).ok).toBe(false);
    }
  });

  it('draws curves inside the box, with a solution that keeps clear of every wall', () => {
    for (let seed = 0; seed < 30; seed++) {
      const rings = 4 + (seed % 7);
      const maze = generateMaze({ cols: rings, rows: rings, algorithm: seed % 3 ? 'wilson' : 'prim', endpoints: seed % 2 ? 'farthest' : 'corners', cellStyle: 'circle', seed });
      const fit = fitMaze(BOX, { ...mazeSpec(maze), mode: 'answer', minCellSizeIn: 0.15 });
      if (!fit.ok) throw new Error(fit.error);
      const drawing = mazeDrawing(fit.layout, maze, 'answer');
      const walls = [...drawing.walls.map((w) => [w.from, w.to]), ...trace(drawing.arcs!)];
      const block = fit.layout.maze!;
      for (const p of walls.flat()) {
        expect(p.x).toBeGreaterThanOrEqual(block.x - 0.5);
        expect(p.x).toBeLessThanOrEqual(block.x + block.width + 0.5);
        expect(p.y).toBeGreaterThanOrEqual(block.y - 0.5);
        expect(p.y).toBeLessThanOrEqual(block.y + block.height + 0.5);
      }
      const [route, ...rest] = trace(drawing.path!.commands!);
      expect(rest).toEqual([]);
      const clear = (drawing.path!.width + drawing.wallWidth) / 2;
      let nearest = Infinity;
      for (const p of dense(route!)) for (const wall of walls) for (let i = 1; i < wall.length; i++) nearest = Math.min(nearest, distance(p, wall[i - 1]!, wall[i]!));
      expect(nearest, `seed ${seed}`).toBeGreaterThan(clear);
      for (const m of drawing.markers) {
        expect(m.label.x).toBeGreaterThanOrEqual(BOX.x - 1e-6);
        const centre = { x: block.x + block.width / 2, y: block.y + block.height / 2 };
        expect(Math.hypot(m.head[0].x - centre.x, m.head[0].y - centre.y)).toBeGreaterThan(block.width / 2);
      }
      const [a, b] = drawing.markers.map((m) => ({ x: m.label.x, y: m.label.y }));
      expect(Math.abs(a!.x - b!.x) + Math.abs(a!.y - b!.y)).toBeGreaterThan(20);
    }
  });

  it('draws a thumbnail without markers', () => {
    const maze = generateMaze({ cols: 9, rows: 9, algorithm: 'prim', cellStyle: 'circle', seed: 3 });
    const fit = fitMazeThumbnail({ x: 0, y: 0, width: 160, height: 180 }, mazeSpec(maze), { label: 'Puzzle 1' });
    if (!fit.ok) throw new Error(fit.error);
    expect(mazeDrawing(fit.layout, maze, 'answer').markers).toEqual([]);
  });
});
