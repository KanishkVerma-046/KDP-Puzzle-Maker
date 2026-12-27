import { describe, expect, it } from 'vitest';
import { forEachSeed } from '../__tests__/helpers';
import { BLOCKLIST_GRID_ONLY, BLOCKLIST_STRICT } from './blocklist';
import { DIRECTION_VECTORS } from './directions';
import { generateWordSearch, WordSearchFitError, WordSearchMessageError } from './generate';
import { messageCells } from './message';
import { longestRun, SHAPE_IDS, SHAPE_MIN_SIZE, shapeCells, shapeMask } from './shapes';
import type { WordSearchOptions, WordSearchResult } from './types';
import { verifyWordSearch } from './verify';

const WORDS = ['Heart', 'Rose', 'Candy', 'Sweet', 'Love', 'Card', 'Gift', 'Note'];
const base: WordSearchOptions = { words: WORDS, size: 15, directions: ['E', 'S', 'SE', 'NE'], seed: 1 };

/** Every straight line's letters with the cells outside the shape left out, both ways. */
function readings(grid: readonly (readonly string[])[]): string[] {
  const n = grid.length;
  const out: string[] = [];
  for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]] as const) {
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++) {
        if (grid[r - dr]?.[c - dc] !== undefined) continue;
        let line = '';
        for (let y = r, x = c; grid[y]?.[x] !== undefined; y += dr, x += dc) line += grid[y]![x];
        out.push(line, [...line].reverse().join(''));
      }
  }
  return out;
}

/** The text of each placed word, so a blocked word inside one is not counted. */
const insideAWord = (result: WordSearchResult, blocked: string) => result.placements.some((p) => p.word.includes(blocked) || [...p.word].reverse().join('').includes(blocked));

describe.each(SHAPE_IDS)('%s word search', (shape) => {
  it.each([SHAPE_MIN_SIZE[shape], 15, 20])('at %i holds letters only inside the shape, with every word in it', (size) => {
    const mask = shapeMask(shape, Math.max(size, 15));
    const n = mask.length;
    forEachSeed(25, (seed) => {
      const result = generateWordSearch({ ...base, size: n, shape, seed });
      expect(result.settings.shape).toBe(shape);
      expect(result.grid.map((row) => row.map((ch) => ch !== ''))).toEqual(mask);
      for (const p of result.placements) {
        const { dRow, dCol } = DIRECTION_VECTORS[p.direction];
        p.cells.forEach((cell, i) => {
          expect(cell).toEqual({ row: p.start.row + dRow * i, col: p.start.col + dCol * i });
          expect(mask[cell.row]![cell.col]).toBe(true);
        });
        expect(p.cells.map((c) => result.grid[c.row]![c.col]).join('')).toBe(p.word);
      }
      expect(verifyWordSearch(result)).toEqual({ ok: true, problems: [] });
      expect(generateWordSearch({ ...result.settings, seed })).toEqual(result);
    });
    expect(size).toBeLessThanOrEqual(n);
  });

  it('never reads a blocked word, even straight across a gap in the shape', () => {
    const size = SHAPE_MIN_SIZE[shape];
    forEachSeed(60, (seed) => {
      const result = generateWordSearch({ words: ['Rose', 'Card', 'Gift'], size, shape, directions: ['E', 'S'], filler: 'frequency', seed });
      const lines = readings(result.grid);
      for (const blocked of [...BLOCKLIST_STRICT, ...BLOCKLIST_GRID_ONLY]) {
        if (insideAWord(result, blocked)) continue;
        expect(lines.filter((line) => line.includes(blocked)), blocked).toEqual([]);
      }
    });
  });
});

describe('a custom blocklist across a gap', () => {
  it('redraws letters that only meet when the gap is skipped', () => {
    // Every two-letter pair of a common letter: across the heart's notch too.
    const blocklist = { gridOnly: ['EE', 'TT'] };
    forEachSeed(40, (seed) => {
      const result = generateWordSearch({ words: ['Card', 'Gift'], size: 11, shape: 'heart', directions: ['E'], blocklist, seed });
      for (const line of readings(result.grid)) expect(line).not.toMatch(/EE|TT/);
      expect(verifyWordSearch(result)).toEqual({ ok: true, problems: [] });
    });
  });

  it('is what verify reports', () => {
    const result = generateWordSearch({ words: ['Card'], size: 11, shape: 'heart', directions: ['E'], blocklist: {}, seed: 3 });
    const row = result.grid[0]!;
    const open = row.flatMap((ch, c) => (ch ? [c] : []));
    const gap = open.findIndex((c, i) => c !== open[0]! + i);
    row[open[gap - 1]!] = 'Q';
    row[open[gap]!] = 'Z';
    expect(verifyWordSearch(result, { strict: [], gridOnly: ['QZ'] }).problems.join(' ')).toMatch(/QZ.*gap/);
  });
});

describe('square grids', () => {
  it('are unchanged: no shape setting, no empty cells', () => {
    const plain = generateWordSearch(base);
    expect('shape' in plain.settings).toBe(false);
    expect(plain.grid.flat().every((ch) => /^[A-Z]$/.test(ch))).toBe(true);
    expect(generateWordSearch({ ...base, shape: undefined })).toEqual(plain);
  });
});

describe('a hidden message in a shape', () => {
  it('spells across the shape’s free cells in reading order', () => {
    forEachSeed(40, (seed) => {
      const result = generateWordSearch({ ...base, shape: 'heart', seed, message: 'Be my valentine' });
      expect(messageCells(result).map((c) => result.grid[c.row]![c.col]).join('')).toBe('BEMYVALENTINE');
      expect(verifyWordSearch(result)).toEqual({ ok: true, problems: [] });
    });
  });

  it('counts only the shape’s cells when it is too long', () => {
    expect(() => generateWordSearch({ words: ['Card', 'Gift'], size: 13, shape: 'star', directions: ['E'], seed: 1, message: 'a'.repeat(shapeCells('star', 13) - 4) })).toThrow(WordSearchMessageError);
  });
});

describe('words that don’t fit a shape', () => {
  it('names the word longer than the shape’s longest line', () => {
    const word = 'ABCDEFGHIJKLM';
    const longest = longestRun('diamond', 13, ['SE']);
    expect(() => generateWordSearch({ words: [word], size: 13, shape: 'diamond', directions: ['SE'], seed: 1 })).toThrow(
      new RegExp(`13 letters, too long for a 13×13 diamond grid.*longest line.* ${longest}\\b`),
    );
  });

  it('lists the words that found no room, naming the shape', () => {
    const words = Array.from({ length: 24 }, (_, i) => `WORDNUMB${String.fromCharCode(65 + i)}`);
    let error: unknown;
    try {
      generateWordSearch({ words, size: 13, shape: 'star', directions: ['E', 'S'], seed: 1 });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(WordSearchFitError);
    expect((error as Error).message).toMatch(/13×13 star grid.*These words did not fit: WORDNUMB.*square/);
  });

  it('uses the fallback counts on words that fit a line of the shape', () => {
    const words = ['Cat', 'Dog', 'Hen', 'Extraordinarily', ...Array.from({ length: 30 }, (_, i) => `ANIMAL${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + Math.floor(i / 26))}`)];
    const result = generateWordSearch({ words, size: 13, shape: 'star', directions: ['E', 'S'], seed: 1, fallbackWordCounts: [8, 5] });
    expect(result.settings.words).not.toContain('Extraordinarily');
    expect(result.settings.words.length).toBeLessThanOrEqual(8);
  });

  it('refuses a size too small to show the shape, and an unknown shape', () => {
    expect(() => generateWordSearch({ ...base, size: 12, shape: 'star' })).toThrow(/star.*13/);
    expect(() => generateWordSearch({ ...base, shape: 'moon' as never })).toThrow(/Unknown grid shape/);
    expect(() => generateWordSearch({ words: ['Cat'], rows: 15, cols: 14, shape: 'heart', directions: ['E'], seed: 1 })).toThrow(/square/);
  });
});
