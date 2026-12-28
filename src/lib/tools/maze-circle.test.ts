import { describe, expect, it } from 'vitest';
import { generateMaze } from '@lib/puzzles';
import {
  applyAudience,
  applyLevel,
  cellError,
  mazeFacts,
  MAZE_DEFAULTS,
  mazeJobItems,
  mazeSearch,
  mazeSizeOf,
  mazeSummary,
  parseMazeSearch,
  perPageAllowed,
  shapeError,
  sizeLimit,
  withCellStyle,
  type MazeMakerSettings,
} from './maze';

const circle = (patch: Partial<MazeMakerSettings> = {}): MazeMakerSettings => ({ ...withCellStyle(MAZE_DEFAULTS, 'circle'), ...patch });
const room = (s: MazeMakerSettings) => sizeLimit(s, s.perPage);
const error = (s: MazeMakerSettings) => cellError(s, room(s));

describe('circular mazes in the maze maker', () => {
  it('keep their rings in the address and the job, leaving the squares’ size alone', () => {
    const s = circle({ rings: 7 });
    expect(mazeSearch(s)).toContain('cells=circle');
    expect(mazeSearch(s)).toContain('rings=7');
    expect(parseMazeSearch(mazeSearch(s))).toEqual(s);
    expect(mazeJobItems(s)[0]!.options).toMatchObject({ cols: 7, rows: 7, cellStyle: 'circle' });
    expect({ cols: s.cols, rows: s.rows }).toEqual({ cols: MAZE_DEFAULTS.cols, rows: MAZE_DEFAULTS.rows });
    expect(withCellStyle(s, '')).toEqual(MAZE_DEFAULTS);
    expect(withCellStyle(s, 'hex')).not.toHaveProperty('rings');
    expect(parseMazeSearch('?rings=9')).not.toHaveProperty('rings');
    expect(parseMazeSearch('?cells=circle&rings=3')).toMatchObject({ rings: 5 });
  });

  it('start with a ring count that fits each level on Letter', () => {
    for (const audience of ['kids', 'adults'] as const) {
      for (const level of ['easy', 'medium', 'hard'] as const) {
        const s = applyLevel(applyAudience(circle(), audience), level);
        expect(error(s), `${audience} ${level}`).toBeNull();
      }
    }
  });

  it('refuse a shape, and only suggest changes that work', () => {
    const s = circle({ shape: 'heart' });
    expect(error(s)).toMatch(/Circular mazes can’t be used with a maze shape/);
    expect(shapeError(s, room(s))).toBeNull();
    let refused = 0;
    for (const audience of ['kids', 'adults'] as const) {
      for (const pageSize of ['letter', '5x8', '8.5x11'] as const) {
        for (const perPage of [1, 2, 4, 6] as const) {
          for (const rings of [5, 9, 40]) {
            for (const endpoints of ['corners', 'farthest'] as const) {
              const now = circle({ audience, pageSize, perPage, rings, endpoints });
              const message = error(now);
              if (!message) {
                expect(rings).toBeLessThanOrEqual(room(now)!.rows);
                continue;
              }
              refused++;
              expect(message).not.toMatch(/squares at|hexagon/);
              if (message.includes('fewer mazes')) expect(perPageAllowed(now).some((n) => n < perPage) || message.includes(' and '), message).toBe(true);
              const fixes: Partial<MazeMakerSettings>[] = [];
              if (message.includes('a size within')) fixes.push({ rings: room(now)!.rows });
              if (message.includes('square cells')) expect(error(withCellStyle(now, ''))).toBeNull();
              if (message.includes('Adults') && !message.includes(' and ')) fixes.push({ audience: 'adults' });
              for (const patch of fixes) {
                const after = error({ ...now, ...patch });
                expect(after === null || after.includes('a size within'), `${message} -> ${after}`).toBe(true);
              }
            }
          }
        }
      }
    }
    expect(refused).toBeGreaterThan(30);
  });

  it('are described by their rings', () => {
    const m = generateMaze({ cols: 7, rows: 7, algorithm: 'prim', cellStyle: 'circle', endpoints: 'farthest', seed: 1 });
    expect(mazeFacts(m)).toMatch(/^Circle of 7 rings\. The solution passes through \d+ cells/);
    expect(mazeSummary([m], 'easy')).toMatch(/^Easy circular maze, 7 rings\. Start at the top, Finish (at the bottom|on the (left|right) side)\./);
    expect(mazeSizeOf(circle({ rings: 8 }))).toEqual({ cols: 8, rows: 8 });
  });
});
