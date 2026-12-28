import { gridRows } from './generate';
import { FILLIN_MIN_LENGTH, FILLIN_SPECS, isFillinSize } from './limits';
import { countFillins } from './solve';
import type { FillinResult } from './types';

/**
 * Checks a number fill-in from its grid and numbers: every run of cells is a listed space,
 * the grid is one piece, no number comes twice or starts with 0, and the solver finds
 * exactly one way to place them. Never throws.
 */
export function verifyFillin(result: FillinResult): { ok: boolean; problems: string[] } {
  try {
    const { rows, entries, settings } = result;
    const { size } = settings;
    const problems: string[] = [];
    if (!isFillinSize(size) || rows.length !== size || rows.some((r) => r.length !== size || /[^\d.]/.test(r))) return { ok: false, problems: ['The grid is the wrong shape.'] };
    const spec = FILLIN_SPECS[size];
    if (entries.length < spec.minNumbers || entries.length > spec.maxNumbers) problems.push(`${entries.length} numbers is outside what a ${size} × ${size} grid holds.`);
    if (entries.some((e) => e.number.length !== e.length || e.length < FILLIN_MIN_LENGTH || e.length > spec.maxLength)) problems.push('A number has the wrong length.');
    if (entries.some((e) => !/^[1-9]\d*$/.test(e.number))) problems.push('A number starts with 0 or is not a number.');
    if (new Set(entries.map((e) => e.number)).size !== entries.length) problems.push('A number comes twice.');
    if (gridRows(size, entries).join('/') !== rows.join('/')) problems.push('The grid does not hold the numbers as listed.');

    const open = (r: number, c: number) => r >= 0 && c >= 0 && r < size && c < size && rows[r]![c] !== '.';
    const listed = new Set(entries.map((e) => `${e.direction} ${e.row} ${e.col} ${e.length}`));
    let runs = 0;
    for (const direction of ['across', 'down'] as const) {
      const [dr, dc] = direction === 'across' ? [0, 1] : [1, 0];
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (!open(r, c) || open(r - dr, c - dc)) continue;
          let length = 1;
          while (open(r + dr * length, c + dc * length)) length++;
          if (length === 1) continue;
          runs++;
          if (!listed.has(`${direction} ${r} ${c} ${length}`)) problems.push(`The ${direction} run at row ${r + 1}, column ${c + 1} is not a listed space.`);
        }
      }
    }
    if (runs !== entries.length) problems.push('A listed space is not in the grid.');

    const cells = rows.join('');
    const reached = new Set<number>([cells.search(/\d/)]);
    for (const i of reached) {
      const r = Math.floor(i / size);
      const c = i % size;
      for (const [y, x] of [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]] as const) if (open(y, x)) reached.add(y * size + x);
    }
    if (reached.size !== cells.replaceAll('.', '').length) problems.push('The grid is not in one piece.');

    const solved = countFillins(entries, entries.map((e) => e.number));
    if (!solved.complete) problems.push('The solver gave up before proving one solution.');
    else if (solved.count !== 1) problems.push(solved.count === 0 ? 'The numbers do not fit the grid.' : 'The numbers fit the grid in more than one way.');
    return { ok: problems.length === 0, problems };
  } catch (error) {
    return { ok: false, problems: [`The puzzle can’t be read: ${error instanceof Error ? error.message : String(error)}`] };
  }
}
