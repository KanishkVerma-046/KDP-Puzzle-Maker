import { describe, expect, it } from 'vitest';
import { generateMaze, MAZE_MIN_CELL_IN, mazePresetFor, mazePresets } from '@lib/puzzles';
import {
  applyAudience,
  applyLevel,
  clampPerPage,
  clampSize,
  MAZE_DEFAULTS,
  MAZE_LIMITS,
  mazeFacts,
  mazeJobItems,
  mazeSearch,
  mazeSummary,
  openingPlace,
  parseMazeSearch,
  pdfFileName,
  perPageAllowed,
  perPageNote,
  presetSize,
  sizeLimit,
  sizeNote,
  titleProblem,
  type MazeMakerSettings,
} from './maze';

const spec = (patch: Partial<MazeMakerSettings> = {}) => ({ ...MAZE_DEFAULTS, ...patch });

describe('maze maker settings', () => {
  it('defaults to one easy kids’ maze of the preset’s middle size on Letter', () => {
    expect(MAZE_DEFAULTS).toMatchObject({ title: 'Maze', audience: 'kids', difficulty: 'easy', cols: 8, rows: 10, algorithm: 'backtracker', endpoints: 'corners', perPage: 1, pageSize: 'letter' });
  });

  it('round-trips every setting but the title through the URL, writing only what differs', () => {
    expect(mazeSearch(MAZE_DEFAULTS)).toBe('?seed=2026');
    const s = spec({ title: 'Class 4B', audience: 'adults', difficulty: 'hard', cols: 30, rows: 40, algorithm: 'prim', endpoints: 'corners', perPage: 2, pageSize: 'a4', answerPage: false, credit: false, seed: 7 });
    const search = mazeSearch(s);
    expect(search).toBe('?aud=adults&level=hard&size=30x40&algo=prim&ends=corners&per=2&page=a4&answers=off&credit=off&seed=7');
    expect(parseMazeSearch(search)).toEqual({ ...s, title: MAZE_DEFAULTS.title });
    // Links made before still open with their title.
    expect(parseMazeSearch(`${search}&title=Class+4B`)).toEqual(s);
  });

  it('takes the algorithm and endpoints from the level when the URL leaves them out', () => {
    expect(parseMazeSearch('?level=hard')).toMatchObject({ difficulty: 'hard', algorithm: 'wilson', endpoints: 'farthest', cols: 14, rows: 18 });
    expect(parseMazeSearch('?aud=adults&level=hard')).toMatchObject({ cols: 32, rows: 43 });
  });

  it('falls back quietly, one value at a time, on anything invalid', () => {
    const parsed = parseMazeSearch('?aud=teens&level=extreme&size=3x500&algo=kruskal&ends=middle&per=3&page=a5&answers=maybe&credit=yes&seed=-4&title=' + 'x'.repeat(80));
    expect(parsed).toEqual({ ...MAZE_DEFAULTS, title: 'x'.repeat(MAZE_LIMITS.titleMax) });
    expect(parseMazeSearch('?size=12x').cols).toBe(MAZE_DEFAULTS.cols);
  });
});

describe('size limits from the PDF fit check', () => {
  it('limits each audience and count on Letter (both pages, title and difficulty, default credit)', () => {
    const table = Object.fromEntries(
      (['kids', 'adults'] as const).flatMap((audience) =>
        (['corners', 'farthest'] as const).map((endpoints) => [
          `${audience} ${endpoints}`,
          ([1, 2, 4, 6] as const).map((n) => {
            const limit = sizeLimit(spec({ audience, endpoints }), n);
            return limit && `${limit.cols}x${limit.rows}`;
          }),
        ]),
      ),
    );
    expect(table).toEqual({
      'kids corners': ['18x19', '8x18', '8x6', null],
      'kids farthest': ['16x19', '6x18', '6x6', null],
      'adults corners': ['49x55', '23x52', '23x21', '23x10'],
      'adults farthest': ['45x55', '19x52', '19x21', '19x10'],
    });
  });

  it('offers only the counts whose largest maze is at least the smallest size, and says why', () => {
    expect(perPageAllowed(spec())).toEqual([1, 2, 4]);
    expect(perPageAllowed(spec({ audience: 'adults' }))).toEqual([1, 2, 4, 6]);
    expect(perPageAllowed(spec({ pageSize: '6x9', endpoints: 'farthest' }))).toEqual([1]);
    expect(perPageNote(spec(), [1, 2, 4])).toBe(`Kids’ mazes on Letter fit up to 4 per page; more would make the squares smaller than ${MAZE_MIN_CELL_IN.kids}\u00A0in.`);
    expect(perPageNote(spec({ audience: 'adults' }), [1, 2, 4, 6])).toBeNull();
    expect(clampPerPage(6, [1, 2, 4])).toBe(4);
    expect(clampPerPage(2, [1])).toBe(1);
  });

  it('names the limit and its reason under the size', () => {
    expect(sizeNote(spec(), { cols: 18, rows: 19 })).toBe(`Up to 18 × 19 squares on Letter, 1 per page, with kids’ squares at least ${MAZE_MIN_CELL_IN.kids}\u00A0in.`);
    expect(sizeNote(spec({ audience: 'adults', perPage: 4, pageSize: '6x9' }), { cols: 15, rows: 15 })).toBe(
      `Up to 15 × 15 squares on 6\u00A0× 9\u00A0in, 4 per page, with adults’ squares at least ${MAZE_MIN_CELL_IN.adults}\u00A0in.`,
    );
  });

  it('clamps the size to the limit and to the smallest size', () => {
    expect(clampSize({ cols: 30, rows: 12 }, { cols: 18, rows: 19 })).toEqual({ cols: 18, rows: 12 });
    expect(clampSize({ cols: 2, rows: 3 }, { cols: 18, rows: 19 })).toEqual({ cols: MAZE_LIMITS.minSize, rows: MAZE_LIMITS.minSize });
  });

  it('refuses a title too long for the heading', () => {
    expect(titleProblem(spec({ title: 'A very long maze title that keeps going and going' , pageSize: '5x8' }))).toMatch(/too long for 5\u00A0× 8\u00A0in/);
    expect(titleProblem(spec())).toBeNull();
  });
});

describe('levels', () => {
  it('sets the middle of the audience’s range for the level, clamped to the limit', () => {
    expect(presetSize('kids', 'easy', null)).toEqual({ cols: 8, rows: 10 });
    expect(presetSize('kids', 'medium', null)).toEqual({ cols: 11, rows: 14 });
    expect(presetSize('kids', 'hard', null)).toEqual({ cols: 14, rows: 18 });
    expect(presetSize('adults', 'easy', null)).toEqual({ cols: 12, rows: 15 });
    expect(presetSize('adults', 'medium', null)).toEqual({ cols: 22, rows: 29 });
    expect(presetSize('adults', 'hard', null)).toEqual({ cols: 32, rows: 43 });
    expect(presetSize('adults', 'medium', { cols: 18, rows: 19 })).toEqual({ cols: 18, rows: 19 });
  });

  it('changing the level sets its algorithm, endpoints and a size that fits', () => {
    expect(applyLevel(spec({ audience: 'adults' }), 'hard')).toMatchObject({ difficulty: 'hard', algorithm: 'wilson', endpoints: 'farthest', cols: 32, rows: 43 });
    expect(applyLevel(spec(), 'hard')).toMatchObject({ cols: 14, rows: 18, endpoints: 'farthest' });
    expect(applyLevel(spec({ audience: 'adults', perPage: 4 }), 'medium')).toMatchObject({ cols: 22, rows: 21 });
    for (const level of ['easy', 'medium', 'hard'] as const) expect(applyLevel(spec(), level).algorithm).toBe(mazePresets[level].algorithm);
  });

  it('changing the audience sets that audience’s size for the level, keeping the paths and Finish', () => {
    const adults = applyAudience(spec({ difficulty: 'medium', cols: 11, rows: 14, algorithm: 'prim' }), 'adults');
    expect(adults).toMatchObject({ audience: 'adults', cols: 22, rows: 29, algorithm: 'prim' });
    expect(applyAudience(adults, 'kids')).toMatchObject({ audience: 'kids', cols: 11, rows: 14, algorithm: 'prim' });
    // On a small trim the kids’ size is clamped to what fits.
    expect(applyAudience(spec({ audience: 'adults', difficulty: 'hard', endpoints: 'farthest', pageSize: '6x9' }), 'kids')).toMatchObject({ cols: 9, rows: 15 });
  });

  // The kids’ ranges are scaled to 0.4\u00A0in squares: on the big pages every level fits whole,
  // and each starts clearly bigger than the one before.
  it.each(['letter', 'a4', '8.5x11'])('kids’ levels grow from easy to hard on %s, each fitting unclamped', (pageSize) => {
    const sizes = (['easy', 'medium', 'hard'] as const).map((level) => {
      const s = applyLevel(spec({ pageSize }), level);
      const preset = mazePresetFor('kids', level);
      const limit = sizeLimit(s, 1)!;
      expect(preset.cols.max, `${level} cols`).toBeLessThanOrEqual(limit.cols);
      expect(preset.rows.max, `${level} rows`).toBeLessThanOrEqual(limit.rows);
      expect({ cols: s.cols, rows: s.rows }).toEqual(presetSize('kids', level, null));
      return s;
    });
    for (const [a, b] of [[sizes[0]!, sizes[1]!], [sizes[1]!, sizes[2]!]]) {
      expect(b.cols).toBeGreaterThanOrEqual(a.cols + 3);
      expect(b.rows).toBeGreaterThanOrEqual(a.rows + 4);
    }
  });

  it('kids’ presets keep the adults’ paths and Finish, with 0.4 in squares; adults’ sizes are unchanged', () => {
    for (const level of ['easy', 'medium', 'hard'] as const) {
      const kids = mazePresetFor('kids', level);
      const adults = mazePresetFor('adults', level);
      expect(kids).toMatchObject({ algorithm: mazePresets[level].algorithm, endpoints: mazePresets[level].endpoints, minCellSizeIn: MAZE_MIN_CELL_IN.kids });
      expect(adults).toMatchObject({ cols: mazePresets[level].cols, rows: mazePresets[level].rows, minCellSizeIn: MAZE_MIN_CELL_IN.adults });
    }
  });
});

describe('jobs, files and words', () => {
  it('makes one job item per maze, seeded by its label', () => {
    expect(mazeJobItems(spec({ perPage: 2 }))).toEqual([
      { kind: 'maze', label: 'puzzle-1', options: { cols: 8, rows: 10, algorithm: 'backtracker', endpoints: 'corners' } },
      { kind: 'maze', label: 'puzzle-2', options: { cols: 8, rows: 10, algorithm: 'backtracker', endpoints: 'corners' } },
    ]);
  });

  it('names the file from the title and difficulty', () => {
    expect(pdfFileName('Kids maze', 'easy')).toBe('kids-maze-easy.pdf');
    expect(pdfFileName('Maze', 'hard')).toBe('maze-hard.pdf');
    expect(pdfFileName('', 'medium')).toBe('maze-medium.pdf');
    expect(pdfFileName('Class 4B', 'easy')).toBe('class-4b-maze-easy.pdf');
    expect(pdfFileName('Mazes for travel', 'easy')).toBe('mazes-for-travel-easy.pdf');
  });

  it('describes where the openings are in plain words', () => {
    const corners = generateMaze({ cols: 12, rows: 15, algorithm: 'backtracker', endpoints: 'corners', seed: 1 });
    expect(openingPlace(corners, corners.openings[0])).toBe('at the top left');
    expect(openingPlace(corners, corners.openings[1])).toBe('at the bottom right');
    const sides = { cols: 9, rows: 9 } as const;
    expect(openingPlace(sides, { cell: 9 * 4 + 8, side: 'E' })).toBe('on the right side, halfway down');
    expect(openingPlace(sides, { cell: 9 * 8 + 4, side: 'S' })).toBe('at the bottom centre');
    expect(openingPlace(sides, { cell: 9, side: 'W' })).toBe('on the left side, near the top');
  });

  it('gives each maze’s size, solution, turns and dead ends in a sentence', () => {
    const maze = generateMaze({ cols: 12, rows: 15, algorithm: 'backtracker', endpoints: 'corners', seed: 1 });
    const { solutionLength, turns, deadEnds } = maze.metrics;
    expect(mazeFacts(maze)).toBe(`12 × 15 squares. The solution passes through ${solutionLength} squares and turns ${turns} times. ${deadEnds} dead ends.`);
    expect(mazeFacts({ ...maze, metrics: { ...maze.metrics, turns: 1, deadEnds: 1 } })).toMatch(/turns once\. 1 dead end\.$/);
    expect(mazeFacts({ ...maze, metrics: { ...maze.metrics, deadEnds: 0 } })).toMatch(/No dead ends\.$/);
  });

  it('sums the mazes up for screen readers: size, Start and Finish, solution length', () => {
    const one = generateMaze({ cols: 12, rows: 15, algorithm: 'backtracker', endpoints: 'corners', seed: 1 });
    expect(mazeSummary([one], 'easy')).toBe(`Easy maze, 12 by 15 squares. Start at the top left, Finish at the bottom right. The solution passes through ${one.metrics.solutionLength} squares.`);
    const two = [1, 2].map((seed) => generateMaze({ cols: 8, rows: 10, algorithm: 'wilson', endpoints: 'farthest', seed }));
    const summary = mazeSummary(two, 'hard');
    expect(summary).toMatch(/^2 hard mazes, 8 by 10 squares each\. Puzzle 1: Start at the top left, Finish .+; solution \d+ squares\. Puzzle 2: Start at the top left, Finish .+; solution \d+ squares\.$/);
  });
});
