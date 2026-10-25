import { describe, expect, it } from 'vitest';
import { DIRECTION_VECTORS, type Direction } from './directions';
import type { Blocklist } from './blocklist';
import type { Placement, WordSearchResult } from './types';
import { verifyWordSearch } from './verify';

function place(
  grid: string[][],
  word: string,
  row: number,
  col: number,
  direction: Direction,
): Placement {
  const { dRow, dCol } = DIRECTION_VECTORS[direction];
  const cells = [...word].map((_, i) => ({ row: row + dRow * i, col: col + dCol * i }));
  cells.forEach((c, i) => (grid[c.row][c.col] = word[i]));
  return { word, display: word.toLowerCase(), start: { row, col }, direction, cells };
}

/** A hand-built 10×10 puzzle: CAT (E) and DOG (S) on a grid of Z. */
function puzzle(): WordSearchResult {
  const grid = Array.from({ length: 10 }, () => Array<string>(10).fill('Z'));
  const placements = [place(grid, 'CAT', 0, 0, 'E'), place(grid, 'DOG', 2, 5, 'S')];
  return {
    grid,
    placements,
    warnings: [],
    seed: 1,
    outputVersion: 1,
    settings: {
      words: ['cat', 'dog'],
      rows: 10,
      cols: 10,
      directions: ['E', 'S'],
      allowOverlap: true,
      filler: 'frequency',
      maxAttempts: 1000,
      blocklistVersion: 1,
      letterFrequencyVersion: 1,
    },
  };
}

const NONE: Blocklist = { strict: [], gridOnly: [] };
const strict = (...words: string[]): Blocklist => ({ strict: words, gridOnly: [] });
const gridOnly = (...words: string[]): Blocklist => ({ strict: [], gridOnly: words });

describe('verifyWordSearch()', () => {
  it('passes a valid puzzle', () => {
    expect(verifyWordSearch(puzzle(), NONE)).toEqual({ ok: true, problems: [] });
  });

  it('flags a placement that does not spell its word', () => {
    const p = puzzle();
    p.grid[0][1] = 'O';
    const { ok, problems } = verifyWordSearch(p, NONE);
    expect(ok).toBe(false);
    expect(problems.join('\n')).toMatch(/"cat".*does not spell/);
  });

  it('flags a direction that is not allowed', () => {
    const p = puzzle();
    p.settings.directions = ['E'];
    expect(verifyWordSearch(p, NONE).problems.join('\n')).toMatch(/"dog".*direction S/);
  });

  it('flags cells that do not follow the start and direction', () => {
    const p = puzzle();
    p.placements[0].cells[2] = { row: 1, col: 2 };
    expect(verifyWordSearch(p, NONE).problems.join('\n')).toMatch(/"cat".*cells/);
  });

  it('flags a listed word that appears a second time', () => {
    const p = puzzle();
    place(p.grid, 'TAC', 9, 0, 'E'); // CAT read westwards
    expect(verifyWordSearch(p, NONE).problems.join('\n')).toMatch(/"cat".*more than once/);
  });

  it('flags a missing placement', () => {
    const p = puzzle();
    p.placements.pop();
    expect(verifyWordSearch(p, NONE).problems.join('\n')).toMatch(/"dog".*not placed/);
  });

  it('flags a blocked word of either tier in the filler', () => {
    const p = puzzle();
    place(p.grid, 'BAD', 7, 3, 'NE');
    expect(verifyWordSearch(p, strict('bad')).problems.join('\n')).toMatch(/blocked word "BAD"/);
    expect(verifyWordSearch(p, gridOnly('bad')).problems.join('\n')).toMatch(/blocked word "BAD"/);
  });

  it('flags a grid-only word that runs from a placed word into the filler', () => {
    const p = puzzle();
    p.grid[0][3] = 'S'; // CAT + filler S reads CATS
    expect(verifyWordSearch(p, gridOnly('CATS')).problems.join('\n')).toMatch(/"CATS"/);
  });

  it('allows a grid-only word that lies inside a placed word', () => {
    expect(verifyWordSearch(puzzle(), gridOnly('AT')).ok).toBe(true);
  });

  it('flags a listed word that contains a strict blocked word', () => {
    const { ok, problems } = verifyWordSearch(puzzle(), strict('AT'));
    expect(ok).toBe(false);
    expect(problems.join('\n')).toMatch(/"cat" contains the blocked word "AT"/);
  });

  it('defaults to the blocklist the puzzle was made with', () => {
    const p = puzzle();
    p.settings.blocklistVersion = 99;
    expect(verifyWordSearch(p).problems.join('\n')).toMatch(/[Bb]locklist version 99/);
    // A custom blocklist recorded in the settings wins over the version.
    p.settings.blocklist = { strict: [], gridOnly: ['BAD'] };
    expect(verifyWordSearch(p)).toEqual({ ok: true, problems: [] });
    place(p.grid, 'BAD', 9, 0, 'E');
    expect(verifyWordSearch(p).problems).toEqual([
      'Grid contains the blocked word "BAD" at row 9, column 0 reading E.',
    ]);
  });

  it('flags letters outside A–Z and a wrong grid size', () => {
    const p = puzzle();
    p.grid[5][5] = 'é';
    p.grid.pop();
    const problems = verifyWordSearch(p, NONE).problems.join('\n');
    expect(problems).toMatch(/9 rows/);
    expect(problems).toMatch(/row 5, column 5/);
  });
});
