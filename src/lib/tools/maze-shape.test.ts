import { describe, expect, it } from 'vitest';
import { generateMaze } from '@lib/puzzles/maze/generate';
import { MAZE_DEFAULTS, mazeFacts, mazeJobItems, mazeSearch, mazeSummary, parseMazeSearch, shapeError, sizeLimit, type MazeMakerSettings } from './maze';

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

  it('name the shape in the words screen readers hear', () => {
    const maze = generateMaze({ cols: 12, rows: 14, algorithm: 'prim', seed: 1, shape: 'heart' });
    expect(mazeFacts(maze)).toContain('12 × 14 squares in a heart shape.');
    expect(mazeSummary([maze], 'easy')).toContain('Easy heart-shaped maze, 12 by 14 squares.');
    expect(mazeSummary([maze, maze], 'easy')).toContain('2 easy heart-shaped mazes');
    expect(mazeSummary([generateMaze({ cols: 12, rows: 14, algorithm: 'prim', seed: 1 })], 'easy')).toContain('Easy maze, 12 by 14 squares.');
  });
});
