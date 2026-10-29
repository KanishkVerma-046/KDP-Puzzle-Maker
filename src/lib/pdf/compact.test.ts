import { describe, expect, it } from 'vitest';
import { fitMaze, fitSudoku, fitWordSearch, fontMetrics, MAZE_STYLES, type Box, type HeadingLayout } from '@lib/pdf';

/*
 * Compact puzzles (several to a page: sheets and the book's multi-up pages) centre their
 * label and content together in their cell, so a cell taller than its puzzle leaves equal
 * room above and below instead of all of it underneath.
 */

const tall: Box = { x: 36, y: 54, width: 400, height: 760 };
const wide: Box = { x: 36, y: 54, width: 520, height: 300 };

/** The room between the box's top and the top of the heading's tallest letters. */
const roomAbove = (box: Box, heading: HeadingLayout) => box.y + box.height - (heading.baseline + fontMetrics(heading.font).ascent * heading.size);

describe('compact puzzles are centred in their box', () => {
  it('sudoku: the label and grid, with equal room above and below', () => {
    for (const box of [tall, wide]) {
      for (const largePrint of [false, true]) {
        const fit = fitSudoku(box, { mode: 'puzzle', compact: true, largePrint, title: 'Puzzle 3', difficultyLabel: 'Hard' });
        if (!fit.ok) throw new Error(fit.error);
        const { heading, grid, style } = fit.layout;
        const below = grid.y - style.thickLine / 2 - box.y;
        expect(below).toBeGreaterThanOrEqual(0);
        expect(roomAbove(box, heading!)).toBeCloseTo(below, 6);
      }
    }
  });

  it('maze: the label and the room its markers reserve, the same wherever the exit turns out to be', () => {
    for (const largePrint of [false, true]) {
      const spec = { cols: 6, rows: 8, endpoints: 'corners' as const, mode: 'puzzle' as const, minCellSizeIn: 0.4, largePrint, title: 'Puzzle 21', compact: true };
      const south = fitMaze(tall, { ...spec, exitSide: 'S' });
      const east = fitMaze(tall, { ...spec, exitSide: 'E' });
      if (!south.ok || !east.ok) throw new Error('should fit');
      // A south exit uses the whole reserved block: Start's band above, Finish's below.
      const below = south.layout.block!.y - tall.y;
      expect(below).toBeGreaterThan(0);
      expect(roomAbove(tall, south.layout.heading!)).toBeCloseTo(below, 6);
      // Mazes in a row line up: the exit side never moves the maze or its label.
      expect(east.layout.maze!.y).toBeCloseTo(south.layout.maze!.y, 9);
      expect(east.layout.heading!.baseline).toBeCloseTo(south.layout.heading!.baseline, 9);
      expect(south.layout.heading!.size).toBe((largePrint ? MAZE_STYLES.largePrint : MAZE_STYLES.standard).label.size);
    }
  });

  it('word search: the heading, grid and word bank together', () => {
    const words = ['APPLE', 'BANANA', 'CHERRY', 'DATE', 'FIG', 'GRAPE', 'KIWI', 'LEMON', 'MANGO', 'PEAR'];
    for (const largePrint of [false, true]) {
      const fit = fitWordSearch(tall, { rows: 10, cols: 10, words }, { mode: 'puzzle', compact: true, largePrint, title: 'Puzzle 4: Fruit' });
      if (!fit.ok) throw new Error(fit.error);
      const { heading, bank, style } = fit.layout;
      const rows = bank!.columns[0]!.length;
      const lastBaseline = bank!.firstBaseline - (rows - 1) * bank!.lineHeight;
      const below = lastBaseline + fontMetrics(style.fonts.words).descent * bank!.size - tall.y;
      expect(below).toBeGreaterThan(0);
      expect(roomAbove(tall, heading!)).toBeCloseTo(below, 6);
    }
  });

  it('pages (not compact) keep the heading at the top, the puzzle centred below it', () => {
    const fit = fitSudoku(tall, { mode: 'puzzle', title: 'Puzzle 3' });
    if (!fit.ok) throw new Error(fit.error);
    expect(roomAbove(tall, fit.layout.heading!)).toBeCloseTo(0, 6);
  });
});
