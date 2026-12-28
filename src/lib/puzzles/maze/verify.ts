import { circleGrid } from './circle';
import { MAX_MAZE_SIZE, MIN_MAZE_SIZE } from './generate';
import { isShapeId } from '../wordsearch/shapes';
import { ALL_WALLS, hexGrid, maskedGrid, mazeGrid, ACROSS, outerSides, SIDE_BITS, type MazeGrid } from './grid';
import { mazeMask, mazeShapeProblem } from './shape';
import { bfs, circleExit, circleStart, farthestExit, HEX_START, hexExit, measure, shapedExit, shapedStart } from './solve';
import type { AnySide, HexSide, MazeResult, Side } from './types';

export interface MazeVerification {
  ok: boolean;
  problems: string[];
}

/**
 * Checks a finished maze: shared walls agree between neighbours; the outer boundary is
 * closed except at the two openings (which are open, on the start and end cells); the
 * maze is a spanning tree (all cells connected, passages = cells − 1); start and end
 * follow the endpoints rule; the solution path runs from start to end through open
 * passages without revisiting a cell; the stored metrics match a fresh measurement. A
 * shaped maze is checked on the shape's squares: no walls outside them, Start and Finish
 * on the outline by the shape's rule. A hex maze is checked on the hexagon field, with
 * its openings on the field's edge by the hex rule.
 * Never throws; reports problems instead.
 */
export function verifyMaze(maze: MazeResult): MazeVerification {
  const problems: string[] = [];
  try {
    check(maze, problems);
  } catch (err) {
    problems.push(`Could not check the maze: ${(err as Error).message}`);
  }
  return { ok: problems.length === 0, problems };
}

function check(maze: MazeResult, problems: string[]): void {
  const { cols, rows, cells, start, end, openings, solutionPath, settings } = maze;
  for (const [name, value] of [['cols', cols], ['rows', rows]] as const) {
    if (!Number.isInteger(value) || value < MIN_MAZE_SIZE || value > MAX_MAZE_SIZE) {
      problems.push(`${name} must be a whole number from ${MIN_MAZE_SIZE} to ${MAX_MAZE_SIZE}, got ${value}.`);
    }
  }
  if (problems.length > 0) return;
  const shape = settings.shape;
  if (shape !== undefined && (!isShapeId(shape) || mazeShapeProblem(shape, cols, rows))) {
    problems.push(`A ${cols}×${rows} maze can’t be the shape "${String(shape)}".`);
    return;
  }
  const style: unknown = settings.cellStyle;
  if (style !== undefined && ((style !== 'hex' && style !== 'circle') || shape !== undefined || (style === 'circle' && cols !== rows))) {
    problems.push(`A maze of ${String(style)} cells${shape ? ` in a ${shape} shape` : ''} can’t be made.`);
    return;
  }
  const hex = style === 'hex';
  const rings = style === 'circle' ? circleGrid(rows) : null;
  const grid: MazeGrid<AnySide> = rings ?? (hex ? hexGrid(cols, rows) : shape ? maskedGrid(cols, rows, mazeMask(shape, cols, rows)) : mazeGrid(cols, rows));
  // The square and shaped rules below are only reached with a square grid.
  const squares = grid as MazeGrid;
  const all = grid.allWalls ?? ALL_WALLS;
  const isCell = (i: unknown): i is number => Number.isInteger(i) && (i as number) >= 0 && (i as number) < grid.cellCount;

  if (!Array.isArray(cells) || cells.length !== grid.cellCount) {
    problems.push(`The maze has ${cells?.length} cells; ${cols}×${rows} needs ${grid.cellCount}.`);
    return;
  }
  cells.forEach((w, i) => {
    if (!Number.isInteger(w) || w < 0 || w > all || (w & ~(rings?.walls(i) ?? all)) !== 0) {
      problems.push(`Walls of cell ${i} must be a bitmask of the sides in 0 to ${all}, got ${w}.`);
    }
  });
  if (!isCell(start) || !isCell(end)) problems.push(`Start ${start} or end ${end} is not a cell.`);
  if (problems.length > 0) return;

  checkWalls(maze, grid, problems);
  const first = rings ? circleStart(rows).cell : shape ? shapedStart(squares).cell : 0;
  const { dist } = bfs(grid, cells, first);
  const unreached = dist.filter((d, i) => d === -1 && grid.mask?.[i] !== false).length;
  if (unreached > 0) problems.push(`The maze is not connected: ${unreached} cells cannot be reached from cell ${first}.`);

  // Endpoints rule.
  if (start !== first) problems.push(`The start is cell ${start}; it must be cell ${first} (${rings ? 'the top of the outer circle' : shape ? 'the top of the shape' : 'top-left'}).`);
  const expectedExit = rings
    ? circleExit(rings, settings.endpoints, dist)
    : hex
    ? hexExit(grid, settings.endpoints, dist, first)
    : shape
    ? shapedExit(squares, settings.endpoints, dist, first)
    : settings.endpoints === 'corners'
      ? { cell: grid.cellCount - 1, side: 'S' as const }
      : farthestExit(squares, dist, 0);
  if (end !== expectedExit.cell) {
    problems.push(`The end is cell ${end}; the '${settings.endpoints}' rule gives cell ${expectedExit.cell}.`);
  }
  const expectedOpenings = [rings ? circleStart(rows) : hex ? { ...HEX_START } : { cell: start, side: 'N' }, expectedExit];
  if (JSON.stringify(openings) !== JSON.stringify(expectedOpenings)) {
    problems.push(`The openings are ${JSON.stringify(openings)}; expected ${JSON.stringify(expectedOpenings)}.`);
  }

  if (checkPath(maze, grid, problems)) {
    const fresh = measure(grid, cells, solutionPath, start, end);
    if (JSON.stringify(fresh) !== JSON.stringify(maze.metrics)) {
      problems.push('The stored metrics differ from a fresh measurement.');
    }
  }
}

/** Wall agreement, outer boundary, openings, and the passage count of a spanning tree. */
function checkWalls(maze: MazeResult, grid: MazeGrid<AnySide>, problems: string[]): void {
  const { cells, openings } = maze;
  let passageCount = 0;
  let inside = 0;
  for (let i = 0; i < grid.cellCount; i++) {
    if (grid.mask?.[i] === false) {
      if (cells[i] !== 0) problems.push(`Cell ${i} is outside the shape but has walls.`);
      continue;
    }
    inside++;
    for (const { cell: j, side } of grid.neighbours(i)) {
      if (j < i) continue;
      const here = (cells[i] & SIDE_BITS[side]) !== 0;
      const back = grid.neighbours(i).find((l) => l.cell === j)!.back ?? ACROSS[side as Side | HexSide];
      const there = (cells[j] & SIDE_BITS[back]) !== 0;
      if (here !== there) {
        problems.push(
          `Wall between cell ${i} and cell ${j} disagrees: ${here ? 'closed' : 'open'} on the ` +
            `${side} side of cell ${i}, ${there ? 'closed' : 'open'} on the other.`,
        );
      }
      if (!here && !there) passageCount++;
    }
    for (const side of outerSides(grid, i)) {
      const isOpening = openings.some((o) => o.cell === i && (o.rim ? 'OUT' : (o.face ?? o.side)) === side);
      const open = (cells[i] & SIDE_BITS[side]) === 0;
      if (open && !isOpening) problems.push(`Outer wall ${side} of cell ${i} is open but is not an opening.`);
      if (!open && isOpening) problems.push(`Opening ${side} of cell ${i} is closed.`);
    }
  }
  if (passageCount !== inside - 1) {
    problems.push(
      `The maze has ${passageCount} passages; a perfect maze of ${inside} cells has ` +
        `${inside - 1} (more means a loop, fewer means a cut-off part).`,
    );
  }
}

/** The solution path's ends, steps and uniqueness of cells. True if it is well formed. */
function checkPath(maze: MazeResult, grid: MazeGrid<AnySide>, problems: string[]): boolean {
  const { cells, start, end, solutionPath: path } = maze;
  const before = problems.length;
  if (!Array.isArray(path) || path.length === 0) {
    problems.push('The solution path is empty.');
    return false;
  }
  const bad = path.find((c) => !Number.isInteger(c) || c < 0 || c >= grid.cellCount);
  if (bad !== undefined) {
    problems.push(`The solution path holds ${bad}, which is not a cell.`);
    return false;
  }
  if (path[0] !== start) problems.push(`The solution path does not begin at the start (cell ${start}).`);
  if (path[path.length - 1] !== end) problems.push(`The solution path does not finish at the end (cell ${end}).`);
  const seen = new Set<number>();
  path.forEach((cell, k) => {
    if (seen.has(cell)) problems.push(`The solution path revisits cell ${cell}.`);
    seen.add(cell);
    if (k === 0) return;
    const link = grid.neighbours(path[k - 1]).find((l) => l.cell === cell);
    if (!link) {
      problems.push(`Solution step ${k}: cell ${path[k - 1]} and cell ${cell} are not adjacent.`);
    } else if (cells[path[k - 1]] & SIDE_BITS[link.side]) {
      problems.push(`Solution step ${k}: a wall separates cell ${path[k - 1]} and cell ${cell}.`);
    }
  });
  return problems.length === before;
}
