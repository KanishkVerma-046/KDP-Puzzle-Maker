import { describe, expect, it } from 'vitest';
import { deriveSeed, generateWordSearch } from '@lib/puzzles';
import { PuzzleJobError } from './client';
import { runJobNow } from './run-now';

describe('runJobNow', () => {
  it('returns the same puzzle the engine makes from the derived seed', async () => {
    const options = { words: ['Cat', 'Dog', 'Horse'], size: 10, directions: ['E', 'S'] as const };
    const [item] = await runJobNow({ jobId: 'j', bookSeed: 5, items: [{ kind: 'wordsearch', label: 'puzzle', options: { ...options, directions: [...options.directions] } }] });
    expect(item).toMatchObject({ type: 'item', seed: deriveSeed(5, 'puzzle') });
    expect(item!.type === 'item' && item!.result).toEqual(generateWordSearch({ ...options, directions: [...options.directions], seed: deriveSeed(5, 'puzzle') }));
  });

  it('throws the job’s fatal error', async () => {
    const run = runJobNow({ jobId: 'j', bookSeed: 5, items: [{ kind: 'wordsearch', label: 'puzzle', options: { words: ['Ox'], size: 10, directions: ['E'] } }] });
    await expect(run).rejects.toBeInstanceOf(PuzzleJobError);
  });
});
