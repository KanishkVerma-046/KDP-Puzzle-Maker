import { describe, expect, it } from 'vitest';
import { carve, mazeGrid, OPPOSITE, outerSides, passages, WALL } from './grid';

describe('mazeGrid()', () => {
  // 3 columns × 2 rows:
  //   0 1 2
  //   3 4 5
  const g = mazeGrid(3, 2);

  it('numbers cells row-major', () => {
    expect(g.cellCount).toBe(6);
    expect(g.cols).toBe(3);
    expect(g.rows).toBe(2);
  });

  it('lists neighbours in N, E, S, W order with the side they lie across', () => {
    expect(g.neighbours(0)).toEqual([
      { cell: 1, side: 'E' },
      { cell: 3, side: 'S' },
    ]);
    expect(g.neighbours(4)).toEqual([
      { cell: 1, side: 'N' },
      { cell: 5, side: 'E' },
      { cell: 3, side: 'W' },
    ]);
  });

  it('caches neighbour lists', () => {
    expect(g.neighbours(4)).toBe(g.neighbours(4));
  });

  it('gives the outer sides of each cell (sides with no neighbour)', () => {
    expect(outerSides(g, 0)).toEqual(['N', 'W']);
    expect(outerSides(g, 1)).toEqual(['N']);
    expect(outerSides(g, 5)).toEqual(['E', 'S']);
  });

  it('has opposite sides and wall bits N=1, E=2, S=4, W=8', () => {
    expect(WALL).toEqual({ N: 1, E: 2, S: 4, W: 8 });
    expect(OPPOSITE).toEqual({ N: 'S', E: 'W', S: 'N', W: 'E' });
  });
});

describe('carve() and passages()', () => {
  it('opens the shared wall on both sides', () => {
    const g = mazeGrid(2, 2);
    const cells = [15, 15, 15, 15];
    carve(cells, 0, { cell: 2, side: 'S' });
    expect(cells).toEqual([15 & ~WALL.S, 15, 15 & ~WALL.N, 15]);
    expect(passages(g, cells, 0)).toEqual([{ cell: 2, side: 'S' }]);
    expect(passages(g, cells, 2)).toEqual([{ cell: 0, side: 'N' }]);
    expect(passages(g, cells, 1)).toEqual([]);
  });
});
