/**
 * Grid layout, derived from one size config so 4×4, 6×6 and 16×16 can follow 9×9.
 * Digits are 1…n with n = boxRows × boxCols; candidate sets are bitmasks (digit d is
 * bit d − 1), so n is capped at 16.
 */
export interface SudokuSize {
  /** Rows per box (2 for 6×6, which has 2×3 boxes). */
  boxRows: number;
  /** Columns per box. */
  boxCols: number;
}

export const SUDOKU_9X9: SudokuSize = Object.freeze({ boxRows: 3, boxCols: 3 });

export const MAX_DIGITS = 16;

export interface Geometry {
  readonly boxRows: number;
  readonly boxCols: number;
  /** Digits per unit, and the side of the grid. */
  readonly n: number;
  readonly cellCount: number;
  /** Bitmask with all n digits set. */
  readonly full: number;
  readonly rowOf: readonly number[];
  readonly colOf: readonly number[];
  readonly boxOf: readonly number[];
  /** Every unit's cells: rows 0…n−1, then columns, then boxes, each in reading order. */
  readonly units: readonly (readonly number[])[];
  /** Per cell, the indexes of its row, column and box units. */
  readonly unitsOf: readonly (readonly [number, number, number])[];
  /** Per cell, every other cell sharing a unit with it, ascending. */
  readonly peers: readonly (readonly number[])[];
  isPeer(a: number, b: number): boolean;
}

const cache = new Map<string, Geometry>();

export function geometry(size: SudokuSize = SUDOKU_9X9): Geometry {
  const { boxRows, boxCols } = size;
  const key = `${boxRows}x${boxCols}`;
  const cached = cache.get(key);
  if (cached) return cached;

  if (!Number.isInteger(boxRows) || !Number.isInteger(boxCols) || boxRows < 1 || boxCols < 1) {
    throw new Error(`Box rows and box cols must be positive whole numbers, got ${key}.`);
  }
  const n = boxRows * boxCols;
  if (n < 2 || n > MAX_DIGITS) {
    throw new Error(`A ${key} box gives ${n} digits; sizes from 2 to ${MAX_DIGITS} are supported.`);
  }

  const cellCount = n * n;
  const rowOf: number[] = [];
  const colOf: number[] = [];
  const boxOf: number[] = [];
  for (let i = 0; i < cellCount; i++) {
    const r = Math.floor(i / n);
    const c = i % n;
    rowOf.push(r);
    colOf.push(c);
    boxOf.push(Math.floor(r / boxRows) * (n / boxCols) + Math.floor(c / boxCols));
  }
  const units: number[][] = Array.from({ length: 3 * n }, () => []);
  for (let i = 0; i < cellCount; i++) {
    units[rowOf[i]].push(i);
    units[n + colOf[i]].push(i);
    units[2 * n + boxOf[i]].push(i);
  }
  const unitsOf = rowOf.map((r, i) => [r, n + colOf[i], 2 * n + boxOf[i]] as const);
  const peerMatrix = new Uint8Array(cellCount * cellCount);
  const peers = unitsOf.map((ids, i) => {
    const set = new Set<number>();
    for (const u of ids) for (const j of units[u]) if (j !== i) set.add(j);
    const list = [...set].sort((a, b) => a - b);
    for (const j of list) peerMatrix[i * cellCount + j] = 1;
    return list;
  });

  const result: Geometry = {
    boxRows,
    boxCols,
    n,
    cellCount,
    full: (1 << n) - 1,
    rowOf,
    colOf,
    boxOf,
    units,
    unitsOf,
    peers,
    isPeer: (a, b) => peerMatrix[a * cellCount + b] === 1,
  };
  cache.set(key, result);
  return result;
}
