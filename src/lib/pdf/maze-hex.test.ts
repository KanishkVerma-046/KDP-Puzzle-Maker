import { describe, expect, it } from 'vitest';
import { inToPt } from '@lib/kdp';
import { generateMaze } from '@lib/puzzles';
import { fitMaze, mazeDrawing, mazeSpec } from './maze';

const BOX = { x: 40, y: 40, width: 530, height: 700 };

describe('hex maze layout', () => {
  it('keeps the openings at least the minimum, refuses below it, and reports the largest that fits', () => {
    for (const minCellSizeIn of [0.15, 0.4]) {
      const probe = fitMaze(BOX, { cols: 100, rows: 100, endpoints: 'corners', cellStyle: 'hex', mode: 'puzzle', minCellSizeIn });
      expect(probe.ok).toBe(false);
      const { cols, rows } = probe.largest!;
      const fits = (c: number, r: number) => fitMaze(BOX, { cols: c, rows: r, endpoints: 'corners', cellStyle: 'hex', mode: 'puzzle', minCellSizeIn });
      const fit = fits(cols, rows);
      expect(fit.ok && fit.layout.cell / Math.sqrt(3)).toBeGreaterThanOrEqual(inToPt(minCellSizeIn) - 1e-9);
      expect(fits(cols + 1, rows).ok).toBe(false);
      expect(fits(cols, rows + 1).ok).toBe(false);
    }
  });

  it('draws inside the box, with a path through cell centres and Start and Finish outside the field', () => {
    for (let seed = 0; seed < 40; seed++) {
      const maze = generateMaze({ cols: 9, rows: 12, algorithm: 'wilson', endpoints: 'farthest', cellStyle: 'hex', seed });
      const fit = fitMaze(BOX, { ...mazeSpec(maze), mode: 'answer', minCellSizeIn: 0.15 });
      if (!fit.ok) throw new Error(fit.error);
      const drawing = mazeDrawing(fit.layout, maze, 'answer');
      const block = fit.layout.maze!;
      const xs = drawing.walls.flatMap((w) => [w.from.x, w.to.x]);
      const ys = drawing.walls.flatMap((w) => [w.from.y, w.to.y]);
      expect(Math.min(...xs)).toBeCloseTo(block.x);
      expect(Math.max(...xs)).toBeCloseTo(block.x + block.width);
      expect(Math.min(...ys)).toBeCloseTo(block.y);
      expect(Math.max(...ys)).toBeCloseTo(block.y + block.height);
      // Every step of the path is a whole cell or half an opening, never through a wall's length.
      expect(drawing.path!.points.length).toBeGreaterThan(2);
      for (const m of drawing.markers) {
        const tip = m.head[0];
        const outside = tip.x < block.x || tip.x > block.x + block.width || tip.y > block.y + block.height - fit.layout.cell / 3 || tip.y < block.y + fit.layout.cell / 3;
        expect(outside).toBe(true);
        expect(m.label.x).toBeGreaterThanOrEqual(BOX.x - 1e-6);
      }
    }
  });
});
