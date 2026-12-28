import { describe, expect, it } from 'vitest';
import { generateMaze } from '@lib/puzzles';
import { cellError, mazeFacts, MAZE_DEFAULTS, mazeJobItems, mazeSearch, parseMazeSearch, shapeError, perPageAllowed, sizeLimit, type MazeMakerSettings } from './maze';

const hex = (patch: Partial<MazeMakerSettings> = {}): MazeMakerSettings => ({ ...MAZE_DEFAULTS, cellStyle: 'hex', ...patch });
const room = (s: MazeMakerSettings) => sizeLimit(s, s.perPage);
const error = (s: MazeMakerSettings) => cellError(s, room(s));

describe('hexagon cells in the maze maker', () => {
  it('are kept in the address and the job, and absent for squares', () => {
    expect(mazeSearch(hex())).toContain('cells=hex');
    expect(parseMazeSearch(mazeSearch(hex())).cellStyle).toBe('hex');
    expect(parseMazeSearch('?cells=round')).not.toHaveProperty('cellStyle');
    expect(mazeSearch(MAZE_DEFAULTS)).not.toContain('cells');
    expect(mazeJobItems(hex())[0]!.options.cellStyle).toBe('hex');
    expect(mazeJobItems(MAZE_DEFAULTS)[0]!.options).not.toHaveProperty('cellStyle');
  });

  it('fit fewer across than squares, and the default fits', () => {
    expect(room(hex())!.cols).toBeLessThan(room(MAZE_DEFAULTS)!.cols);
    expect(error(hex())).toBeNull();
    expect(error(MAZE_DEFAULTS)).toBeNull();
  });

  it('refuse a shape with changes that work', () => {
    const s = hex({ shape: 'heart', cols: 14, rows: 14, audience: 'adults' });
    expect(error(s)).toMatch(/can’t be used with a maze shape/);
    expect(shapeError(s, room(s))).toBeNull();
    const { shape: _, ...rectangle } = s;
    expect(error(rectangle)).toBeNull();
    const { cellStyle: __, ...square } = s;
    expect(shapeError(square, room(square))).toBeNull();
  });

  it('only suggest changes that each work', () => {
    let refused = 0;
    for (const audience of ['kids', 'adults'] as const) {
      for (const pageSize of ['letter', '5x8', '8.5x11'] as const) {
        for (const perPage of [1, 2, 4, 6] as const) {
          for (const [cols, rows] of [[8, 10], [14, 18], [30, 40]] as const) {
            const s = hex({ audience, pageSize, perPage, cols, rows });
            const message = error(s);
            if (!message) continue;
            refused++;
            const fixed: MazeMakerSettings[] = [];
            if (message.includes('a size within')) fixed.push({ ...s, cols: Math.min(cols, room(s)!.cols), rows: Math.min(rows, room(s)!.rows) });
            if (message.includes('square cells')) {
              const { cellStyle: _, ...square } = s;
              expect(cols <= room(square)!.cols && rows <= room(square)!.rows, message).toBe(true);
            }
            if (message.includes('fewer mazes')) fixed.push({ ...s, perPage: 1 });
            if (message.includes('Adults')) fixed.push({ ...s, audience: 'adults' });
            for (const next of fixed) {
              // Either clear, or left with a size the page now holds.
              const after = error(next);
              expect(after === null || after.includes('a size within'), `${message} -> ${after}`).toBe(true);
            }
          }
        }
      }
    }
    expect(refused).toBeGreaterThan(20);
  });

  it('never suggest a larger page that isn’t larger', () => {
    for (const pageSize of ['a4', '8.27x11.69'] as const) {
      const message = error(hex({ pageSize, cols: 10, rows: 12 }))!;
      expect(message).toContain('holds at most');
      expect(message).not.toContain('larger page');
    }
  });

  it('suggest, where nothing fits, changes that clear the refusal alone or say a size is next', () => {
    const s = hex({ perPage: 6, difficulty: 'hard', cols: 14, rows: 18 });
    const message = error(s)!;
    expect(message).toMatch(/Not even/);
    expect(message).toMatch(/, then a size that fits\.$/);
    const small = hex({ perPage: 6, cols: 8, rows: 10 });
    expect(error(small)).not.toContain('then a size');
    expect(error({ ...small, perPage: 1 })).toBeNull();
  });

  it('are called hexagons', () => {
    expect(mazeFacts(generateMaze({ cols: 8, rows: 9, algorithm: 'prim', cellStyle: 'hex', seed: 1 }))).toMatch(/^8 × 9 hexagons\..*through \d+ hexagons/);
  });

  it('where only two changes together make room, names both and never a disabled count alone', () => {
    const s = hex({ pageSize: '5x8', perPage: 2, endpoints: 'farthest' });
    expect(perPageAllowed(s)).toEqual([]);
    expect(error(s)).toMatch(/Choose a larger page and fewer mazes per page, then a size that fits\.$/);
    expect(error({ ...s, perPage: 1, pageSize: 'letter', cols: 5, rows: 5 })).toBeNull();
  });
});
