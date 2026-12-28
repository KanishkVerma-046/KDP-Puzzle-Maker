/*
 * A line solver: each row and column in turn, every cell that is the same in all the ways
 * its numbers can still be placed is settled. It only ever makes forced moves, so a grid it
 * finishes has exactly one solution and needs no guessing. A grid it cannot finish is
 * refused, though it may still have one solution.
 */

/** A cell: 1 shaded, 0 blank, -1 not yet known. */
export type Cell = -1 | 0 | 1;

/** The run lengths of shaded cells in a line; none for a blank line. */
export function runsOf(line: ArrayLike<number>): number[] {
  const runs: number[] = [];
  let run = 0;
  for (let i = 0; i <= line.length; i++) {
    if (line[i] === 1) run++;
    else if (run) {
      runs.push(run);
      run = 0;
    }
  }
  return runs;
}

/** `can[i * (k + 1) + j]`: the first `i` cells can hold exactly the first `j` runs. */
function prefixes(line: readonly Cell[], runs: readonly number[]): Uint8Array {
  const n = line.length;
  const width = runs.length + 1;
  const can = new Uint8Array((n + 1) * width);
  can[0] = 1;
  for (let i = 1; i <= n; i++) {
    for (let j = 0; j < width; j++) {
      let ok = line[i - 1] !== 1 && can[(i - 1) * width + j] === 1;
      const length = j ? runs[j - 1]! : 0;
      if (!ok && j && i >= length && !line.slice(i - length, i).includes(0)) {
        ok = i === length ? j === 1 : line[i - length - 1] !== 1 && can[(i - length - 1) * width + j - 1] === 1;
      }
      can[i * width + j] = ok ? 1 : 0;
    }
  }
  return can;
}

/** The line with every forced cell settled, or null when the runs cannot be placed at all. */
export function solveLine(line: readonly Cell[], runs: readonly number[]): Cell[] | null {
  const n = line.length;
  const k = runs.length;
  const width = k + 1;
  const before = prefixes(line, runs);
  const after = prefixes([...line].reverse(), [...runs].reverse());
  if (!before[n * width + k]) return null;
  const shaded = new Uint8Array(n);
  const blank = new Uint8Array(n);
  for (let p = 0; p < n; p++) {
    if (line[p] === 1) continue;
    for (let j = 0; j <= k; j++) if (before[p * width + j] && after[(n - p - 1) * width + k - j]) blank[p] = 1;
  }
  for (let j = 0; j < k; j++) {
    const length = runs[j]!;
    for (let start = 0; start + length <= n; start++) {
      const end = start + length;
      const left = start === 0 ? j === 0 : line[start - 1] !== 1 && before[(start - 1) * width + j] === 1;
      const right = end === n ? j === k - 1 : line[end] !== 1 && after[(n - end - 1) * width + k - j - 1] === 1;
      if (left && right && !line.slice(start, end).includes(0)) shaded.fill(1, start, end);
    }
  }
  return Array.from({ length: n }, (_, p) => (shaded[p] && blank[p] ? -1 : shaded[p] ? 1 : 0));
}

export interface NonogramSolution {
  /** Row by row. */
  cells: Cell[][];
  /** Every cell settled: the one and only solution. */
  solved: boolean;
  /** The numbers cannot all be true. */
  contradiction: boolean;
}

export function solveNonogram(rowRuns: readonly (readonly number[])[], colRuns: readonly (readonly number[])[]): NonogramSolution {
  const height = rowRuns.length;
  const width = colRuns.length;
  const cells: Cell[][] = Array.from({ length: height }, () => Array<Cell>(width).fill(-1));
  // Lines to look at: rows 0..height-1, then columns. A settled cell queues the crossing line.
  const queue = Array.from({ length: height + width }, (_, i) => i);
  const queued = new Set(queue);
  for (let at = 0; at < queue.length; at++) {
    const id = queue[at]!;
    queued.delete(id);
    const row = id < height;
    const index = row ? id : id - height;
    const line = row ? cells[index]! : cells.map((r) => r[index]!);
    const next = solveLine(line, row ? rowRuns[index]! : colRuns[index]!);
    if (!next) return { cells, solved: false, contradiction: true };
    next.forEach((value, i) => {
      if (value === line[i]) return;
      cells[row ? index : i]![row ? i : index] = value;
      const crossing = row ? height + i : i;
      if (!queued.has(crossing)) {
        queued.add(crossing);
        queue.push(crossing);
      }
    });
  }
  return { cells, solved: cells.every((r) => !r.includes(-1)), contradiction: false };
}
