import { describe, expect, it } from 'vitest';
import { DIRECTIONS } from './directions';
import { MAX_GRID_SIZE } from './limits';
import { gappedLines, longestRun, SHAPE_IDS, SHAPE_MIN_SIZE, shapeCells, shapeMask, shapeOutline } from './shapes';

const sizes = (shape: (typeof SHAPE_IDS)[number]) => Array.from({ length: MAX_GRID_SIZE - SHAPE_MIN_SIZE[shape] + 1 }, (_, i) => SHAPE_MIN_SIZE[shape] + i);

describe.each(SHAPE_IDS)('%s mask', (shape) => {
  it.each(sizes(shape))('at %i is mirrored, fills the square and is one piece', (n) => {
    const mask = shapeMask(shape, n);
    expect(mask).toHaveLength(n);
    for (const row of mask) expect(row).toEqual([...row].reverse());
    // Touches all four edges, so the cell size is the square grid's.
    expect(mask[0]!.some(Boolean)).toBe(true);
    expect(mask[n - 1]!.some(Boolean)).toBe(true);
    expect(mask.some((row) => row[0])).toBe(true);
    // Not the square, but big enough to hold words.
    const cells = shapeCells(shape, n);
    expect(cells).toBeLessThan(n * n);
    expect(cells).toBeGreaterThan(0.35 * n * n);
    // One piece, counting diagonal touches.
    const seen = new Set<string>();
    const start = mask[0]!.indexOf(true);
    const queue: [number, number][] = [[0, start]];
    seen.add(`0,${start}`);
    while (queue.length) {
      const [r, c] = queue.pop()!;
      for (let dr = -1; dr <= 1; dr++)
        for (let dc = -1; dc <= 1; dc++) {
          const [y, x] = [r + dr, c + dc];
          if (mask[y]?.[x] && !seen.has(`${y},${x}`)) {
            seen.add(`${y},${x}`);
            queue.push([y, x]);
          }
        }
    }
    expect(seen.size).toBe(cells);
  });

  it.each(sizes(shape))('at %i has an outline that encloses exactly its cells', (n) => {
    // Even-odd count of the vertical edges left of each cell centre.
    const loops = shapeOutline(shape, n);
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++) {
        let crossings = 0;
        for (const loop of loops) {
          loop.forEach(([x, y], i) => {
            const [x2, y2] = loop[(i + 1) % loop.length]!;
            expect(x === x2 || y === y2).toBe(true);
            if (x === x2 && x < c + 0.5 && Math.min(y, y2) < r + 0.5 && Math.max(y, y2) > r + 0.5) crossings++;
          });
        }
        expect(crossings % 2 === 1).toBe(shapeMask(shape, n)[r]![c]);
      }
  });
});

describe('longestRun', () => {
  it('is the longest unbroken run in the chosen directions', () => {
    expect(longestRun('cross', 15, ['E'])).toBe(15);
    expect(longestRun('cross', 15, ['SE'])).toBeLessThan(15);
    expect(longestRun('diamond', 10, DIRECTIONS)).toBe(10);
  });
});

describe('gappedLines', () => {
  it('lists the lines that leave the shape and come back, in reading order', () => {
    // The heart's notch splits its top row.
    const top = shapeMask('heart', 11)[0]!.flatMap((open, c) => (open ? [c] : []));
    expect(gappedLines('heart', 11)).toContainEqual(top);
    for (const line of gappedLines('circle', 15)) expect(line.length).toBeGreaterThan(1);
  });
});
