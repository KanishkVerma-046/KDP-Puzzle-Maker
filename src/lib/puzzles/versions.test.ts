import { describe, expect, it } from 'vitest';
import { latestVersion, resolveVersion } from './versions';

const TABLE = { 1: 'one', 2: 'two', 3: 'three' } as const;

describe('resolveVersion()', () => {
  it('defaults to the latest version', () => {
    expect(latestVersion(TABLE)).toBe(3);
    expect(resolveVersion('Thing', TABLE, undefined)).toEqual({ version: 3, value: 'three' });
  });

  it('returns an older version when asked, so old settings regenerate identically', () => {
    expect(resolveVersion('Thing', TABLE, 1)).toEqual({ version: 1, value: 'one' });
  });

  it('rejects an unknown version, naming the data and the known versions', () => {
    expect(() => resolveVersion('Blocklist', TABLE, 4)).toThrow(/Blocklist version 4.*1, 2, 3/);
    expect(() => resolveVersion('Blocklist', TABLE, 1.5)).toThrow(/1\.5/);
  });
});
