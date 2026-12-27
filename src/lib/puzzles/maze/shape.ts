import { stretchedMask, type ShapeId } from '../wordsearch/shapes';

/*
 * Shaped mazes (R19): which cells of a cols × rows grid belong to the maze. The shapes are
 * the word search's, stretched to the grid, so a maze keeps the size chosen and its squares
 * are as large as a rectangle's. Leaf module: page code reads it without the engine.
 */

/** The fewest squares across and down at which each shape is still easy to recognise. */
export const MAZE_SHAPE_MIN: Readonly<Record<ShapeId, number>> = {
  heart: 11,
  circle: 8,
  star: 13,
  diamond: 10,
  tree: 11,
  cross: 9,
};

/** The longer side may be at most this many times the shorter: stretched further, a shape is lost. */
export const MAZE_SHAPE_MAX_STRETCH = 1.5;

/** Why `shape` can't be drawn at this size: too few squares, or stretched too far; null when it can. */
export function mazeShapeProblem(shape: ShapeId, cols: number, rows: number): 'small' | 'stretched' | null {
  if (Math.min(cols, rows) < MAZE_SHAPE_MIN[shape]) return 'small';
  return Math.max(cols, rows) > Math.min(cols, rows) * MAZE_SHAPE_MAX_STRETCH ? 'stretched' : null;
}

/**
 * The maze's cells, row-major: `true` for each one inside the shape, joined through cell
 * sides so every cell of a maze can be reached. A tip that only touches the rest at a
 * corner (a star's foot) is joined by filling in that corner.
 */
export function mazeMask(shape: ShapeId, cols: number, rows: number): boolean[] {
  const mask = stretchedMask(shape, cols, rows).flat();
  const beside = (i: number) => {
    const x = i % cols;
    return [i - cols, x < cols - 1 ? i + 1 : -1, i + cols, x > 0 ? i - 1 : -1].filter((n) => n >= 0 && n < mask.length);
  };
  for (;;) {
    const piece = pieces(mask, beside);
    const sizes: number[] = [];
    for (const p of piece) if (p >= 0) sizes[p] = (sizes[p] ?? 0) + 1;
    const main = sizes.indexOf(Math.max(...sizes));
    if (sizes.length === 1) return mask;
    const corners = mask.flatMap((inside, i) => {
      const near = inside ? [] : beside(i).filter((n) => mask[n]).map((n) => piece[n]);
      return near.includes(main) && near.some((p) => p !== main) ? [i] : [];
    });
    // Nothing left to join at a corner: a piece apart from the shape is left out.
    if (corners.length === 0) return mask.map((inside, i) => inside && piece[i] === main);
    for (const i of corners) mask[i] = true;
  }
}

/** Each cell's piece number (cells joined through their sides), or -1 outside the mask. */
function pieces(mask: readonly boolean[], beside: (i: number) => number[]): number[] {
  const piece = new Array<number>(mask.length).fill(-1);
  let count = 0;
  mask.forEach((inside, first) => {
    if (!inside || piece[first] !== -1) return;
    piece[first] = count;
    const queue = [first];
    for (let q = 0; q < queue.length; q++) {
      for (const next of beside(queue[q]!)) {
        if (!mask[next] || piece[next] !== -1) continue;
        piece[next] = count;
        queue.push(next);
      }
    }
    count++;
  });
  return piece;
}
