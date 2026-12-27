import { describe, expect, it } from 'vitest';
import { generateMaze } from '@lib/puzzles/maze/generate';
import { MAZE_SHAPE_MIN } from '@lib/puzzles/maze/shape';
import { SHAPE_IDS } from '@lib/puzzles/wordsearch/shapes';
import { pageSizeOptions } from './generator';
import { endpointHint, ENDPOINT_LABELS, MAZE_AUDIENCES, MAZE_DEFAULTS, mazeFacts, mazeJobItems, mazeSearch, mazeSummary, parseMazeSearch, PER_PAGE_COUNTS, shapeError, sizeLimit, type MazeMakerSettings } from './maze';

const settings = (patch: Partial<MazeMakerSettings> = {}): MazeMakerSettings => ({ ...MAZE_DEFAULTS, cols: 12, rows: 14, shape: 'heart', ...patch });

describe('maze shapes in the maker', () => {
  it('are off by default: no setting, URL parameter or job option', () => {
    expect('shape' in MAZE_DEFAULTS).toBe(false);
    expect('shape' in parseMazeSearch('')).toBe(false);
    expect('shape' in parseMazeSearch('?shape=moon')).toBe(false);
    expect(mazeSearch(MAZE_DEFAULTS)).not.toContain('shape');
    expect('shape' in mazeJobItems(MAZE_DEFAULTS)[0]!.options).toBe(false);
  });

  it('round-trip through the URL and reach the job', () => {
    const s = settings({ shape: 'tree' });
    expect(mazeSearch(s)).toContain('shape=tree');
    expect(parseMazeSearch(mazeSearch(s))).toEqual(s);
    expect(mazeJobItems(s)[0]!.options.shape).toBe('tree');
  });

  it('say what a size that can’t show the shape needs', () => {
    const limit = sizeLimit(MAZE_DEFAULTS, 1);
    expect(shapeError(settings(), limit)).toBeNull();
    expect(shapeError(settings({ cols: 8, rows: 10 }), limit)).toBe('The heart shape needs at least 11 × 11 squares. Choose a larger size, or the rectangle.');
    expect(shapeError(settings({ cols: 11, rows: 18 }), limit)).toContain('one and a half times');
    expect(shapeError(settings({ shape: 'star', perPage: 4 }), { cols: 8, rows: 10 })).toContain('at most 8 × 10 squares');
    const { shape: _, ...rectangle } = settings({ cols: 5, rows: 30 });
    expect(shapeError(rectangle, limit)).toBeNull();
  });

  it('only suggest changes that are possible and make room for the shape', () => {
    const pages = pageSizeOptions().flatMap((o) => ('options' in o ? o.options : [o])).map((o) => o.value as MazeMakerSettings['pageSize']);
    let refused = 0;
    for (const pageSize of pages)
      for (const audience of MAZE_AUDIENCES)
        for (const perPage of PER_PAGE_COUNTS)
          for (const shape of SHAPE_IDS)
            for (const [cols, rows] of [[14, 16], [5, 13]] as const) {
              const s = settings({ pageSize, audience, perPage, shape, cols, rows });
              const limit = sizeLimit(s, perPage);
              const message = shapeError(s, limit);
              if (!message) continue;
              refused++;
              const min = MAZE_SHAPE_MIN[shape];
              const holds = (patch: Partial<MazeMakerSettings>) => {
                const l = sizeLimit({ ...s, ...patch }, patch.perPage ?? perPage);
                return l !== null && Math.min(l.cols, l.rows) >= min;
              };
              const at = `${pageSize} ${audience} ${perPage} ${shape} ${cols}×${rows}: ${message}`;
              if (message.includes('fewer mazes per page')) expect(PER_PAGE_COUNTS.some((n) => n < perPage && holds({ perPage: n })), at).toBe(true);
              if (message.includes('Adults')) expect(audience === 'kids' && holds({ audience: 'adults' }), at).toBe(true);
              if (message.includes('a larger page')) expect(pages.some((p) => holds({ pageSize: p })), at).toBe(true);
              if (/(larger|another|Change the) size|size within/.test(message)) expect(holds({}), at).toBe(true);
              // Where this page holds the shape, a size change is what is offered.
              if (holds({})) expect(message, at).toMatch(/larger size|size within|Change the size/);
              expect(message, at).toContain('rectangle');
            }
    expect(refused).toBeGreaterThan(50);
  });

  it('give hints that are true for a shape', () => {
    expect(endpointHint('corners', undefined)).toBe(ENDPOINT_LABELS.corners.hint);
    for (const ends of ['corners', 'farthest'] as const) {
      expect(endpointHint(ends, 'star')).toContain('Start at the top of the shape');
      expect(endpointHint(ends, 'star')).not.toMatch(/top left|bottom right/);
    }
  });

  it('name the shape in the words screen readers hear', () => {
    const maze = generateMaze({ cols: 12, rows: 14, algorithm: 'prim', seed: 1, shape: 'heart' });
    expect(mazeFacts(maze)).toContain('12 × 14 squares in a heart shape.');
    expect(mazeSummary([maze], 'easy')).toContain('Easy heart-shaped maze, 12 by 14 squares.');
    expect(mazeSummary([maze, maze], 'easy')).toContain('2 easy heart-shaped mazes');
    expect(mazeSummary([generateMaze({ cols: 12, rows: 14, algorithm: 'prim', seed: 1 })], 'easy')).toContain('Easy maze, 12 by 14 squares.');
  });
});
