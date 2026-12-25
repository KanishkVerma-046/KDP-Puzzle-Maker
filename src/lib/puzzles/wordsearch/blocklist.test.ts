import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { forEachSeed } from '../__tests__/helpers';
import {
  BLOCKLIST_GRID_ONLY,
  BLOCKLIST_GRID_ONLY_V1,
  BLOCKLIST_GRID_ONLY_V2,
  BLOCKLIST_STRICT,
  BLOCKLIST_STRICT_V1,
  BLOCKLIST_STRICT_V2,
  BLOCKLISTS,
  LATEST_BLOCKLIST_VERSION,
} from './blocklist';
import { generateWordSearch } from './generate';
import { findOccurrences } from './scan';
import { verifyWordSearch } from './verify';

const WORDS = ['Elephant', 'Giraffe', 'Zebra', 'Lion', 'Tiger', 'Monkey', 'Panda', 'Otter'];
const options = (seed: number) => ({ words: WORDS, size: 15, directions: ['E', 'S', 'SE', 'NE'] as const, seed });
const fingerprint = (r: ReturnType<typeof generateWordSearch>) => createHash('sha256').update(JSON.stringify([r.grid, r.placements])).digest('hex').slice(0, 16);

describe('blocklist versions', () => {
  it('keeps version 1 as published and adds version 2 on top of it', () => {
    const hash = (list: readonly string[]) => createHash('sha256').update(list.join()).digest('hex').slice(0, 16);
    expect([BLOCKLIST_STRICT_V1.length, BLOCKLIST_GRID_ONLY_V1.length]).toEqual([33, 22]);
    expect(BLOCKLIST_STRICT_V2).toEqual(expect.arrayContaining([...BLOCKLIST_STRICT_V1]));
    expect(BLOCKLIST_GRID_ONLY_V2).toEqual(expect.arrayContaining([...BLOCKLIST_GRID_ONLY_V1]));
    expect([BLOCKLIST_STRICT_V2.length, BLOCKLIST_GRID_ONLY_V2.length]).toEqual([36, 52]);
    expect(new Set([...BLOCKLIST_STRICT_V2, ...BLOCKLIST_GRID_ONLY_V2]).size).toBe(88);
    expect(hash([...BLOCKLIST_STRICT_V1, ...BLOCKLIST_GRID_ONLY_V1])).toBe('7056b18f2dff0e70');
    expect(LATEST_BLOCKLIST_VERSION).toBe(2);
    expect([BLOCKLIST_STRICT, BLOCKLIST_GRID_ONLY]).toEqual([BLOCKLIST_STRICT_V2, BLOCKLIST_GRID_ONLY_V2]);
    expect(BLOCKLISTS[1]).toEqual({ strict: BLOCKLIST_STRICT_V1, gridOnly: BLOCKLIST_GRID_ONLY_V1 });
  });

  it('blocks the disguised spellings in grids without refusing the words they hide in', () => {
    for (const word of ['NIGA', 'NIGR', 'CNUT', 'PHAG', 'BICH', 'BOOB', 'PHUC', 'KUNT', 'FUX', 'JIZ']) {
      expect(BLOCKLIST_GRID_ONLY_V2).toContain(word);
      expect(BLOCKLIST_STRICT_V2).not.toContain(word);
    }
    const own = generateWordSearch({ words: ['Shenanigan', 'Booby', 'Otter'], size: 12, directions: ['E', 'S'], seed: 1 });
    expect(verifyWordSearch(own)).toEqual({ ok: true, problems: [] });
  });

  // Seeds whose version 1 grid spells a word only version 2 blocks (F-015), with the grids as version 1 made them.
  it.each([
    [2, 'a9c7cf84e0e2f509'],
    [4, 'b3bcae07b21e6042'],
    [7, 'eab3e36de3b46463'],
  ])('seed %i: version 1 gives the grid it always gave; version 2 redraws the word away', (seed, v1) => {
    const added = [...BLOCKLIST_STRICT_V2, ...BLOCKLIST_GRID_ONLY_V2].filter((w) => ![...BLOCKLIST_STRICT_V1, ...BLOCKLIST_GRID_ONLY_V1].includes(w));
    const old = generateWordSearch({ ...options(seed), blocklistVersion: 1 });
    expect(fingerprint(old)).toBe(v1);
    expect(old.settings.blocklistVersion).toBe(1);
    expect(added.some((w) => findOccurrences(old.grid, w).length > 0)).toBe(true);
    expect(generateWordSearch({ ...old.settings, seed })).toEqual(old);
    const now = generateWordSearch(options(seed));
    expect(now.settings.blocklistVersion).toBe(2);
    expect(added.filter((w) => findOccurrences(now.grid, w).length > 0)).toEqual([]);
    expect(verifyWordSearch(now)).toEqual({ ok: true, problems: [] });
  });

  it('changes only grids that held an added word', () => {
    let same = 0;
    forEachSeed(100, (seed) => {
      const one = generateWordSearch({ ...options(seed), blocklistVersion: 1 });
      const two = generateWordSearch(options(seed));
      if (verifyWordSearch(one, BLOCKLISTS[2]).ok) {
        same++;
        expect(two.grid).toEqual(one.grid);
      }
    });
    expect(same).toBeGreaterThan(50);
  });
});
