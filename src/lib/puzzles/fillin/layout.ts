import type { Rng } from '../rng';
import { FILLIN_MIN_LENGTH, type FillinSpec } from './limits';
import type { FillinSpace } from './types';

/*
 * The grid's shape: spaces laid criss-cross, each new one crossing one already there. A new
 * space never runs alongside or end to end with another, so every run of two or more open
 * cells is a space.
 */

/** Places tried for each new space, and how many that fit are compared. */
const TRIES = 600;
const COMPARED = 24;

const BIT = { across: 1, down: 2 } as const;

export function layoutSpaces(size: number, { maxLength, maxNumbers }: FillinSpec, rng: Rng): FillinSpace[] {
  const cells = new Uint8Array(size * size);
  const at = (row: number, col: number) => (row < 0 || col < 0 || row >= size || col >= size ? 0 : cells[row * size + col]!);
  const spaces: FillinSpace[] = [];
  const add = (space: FillinSpace) => {
    const { row, col, direction, length } = space;
    for (let i = 0; i < length; i++) cells[direction === 'across' ? row * size + col + i : (row + i) * size + col]! |= BIT[direction];
    spaces.push(space);
  };

  /** How many spaces it would cross, or 0 when it can't go there. */
  const crossings = ({ row, col, direction, length }: FillinSpace): number => {
    const dr = direction === 'down' ? 1 : 0;
    const dc = 1 - dr;
    if (row < 0 || col < 0 || row + dr * (length - 1) >= size || col + dc * (length - 1) >= size) return 0;
    if (at(row - dr, col - dc) || at(row + dr * length, col + dc * length)) return 0;
    let crossed = 0;
    for (let i = 0; i < length; i++) {
      const r = row + dr * i;
      const c = col + dc * i;
      const cell = at(r, c);
      if (cell & BIT[direction]) return 0;
      if (cell) crossed++;
      else if (at(r - dc, c - dr) || at(r + dc, c + dr)) return 0;
    }
    return crossed;
  };

  // The one longest number first, across, somewhere in the middle third.
  add({ row: rng.int(Math.floor(size / 3), Math.ceil((2 * size) / 3) - 1), col: rng.int(0, size - maxLength), direction: 'across', length: maxLength });

  while (spaces.length < maxNumbers) {
    const open: number[] = [];
    cells.forEach((bits, i) => bits && bits !== 3 && open.push(i));
    let best: FillinSpace | null = null;
    let most = 0;
    for (let tried = 0, fitted = 0; tried < TRIES && fitted < COMPARED; tried++) {
      const cell = rng.pick(open);
      const direction = cells[cell] === BIT.across ? 'down' : 'across';
      const length = rng.int(FILLIN_MIN_LENGTH, maxLength - 1);
      const offset = rng.int(0, length - 1);
      const space: FillinSpace = {
        row: Math.floor(cell / size) - (direction === 'down' ? offset : 0),
        col: (cell % size) - (direction === 'across' ? offset : 0),
        direction,
        length,
      };
      const crossed = crossings(space);
      if (!crossed) continue;
      fitted++;
      if (crossed > most) {
        most = crossed;
        best = space;
      }
    }
    if (!best) break;
    add(best);
  }
  return spaces;
}
