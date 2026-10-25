import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Puzzles must be reproducible from a seed, so non-test sources in src/lib may not use
// the global unseeded random source. Reads the files straight from disk (not through
// Vite's module graph), so the persistent module cache can never serve a stale list.
const libDir = fileURLToPath(new URL('.', import.meta.url));
const sources = readdirSync(libDir, { recursive: true, encoding: 'utf8' })
  .map((path) => path.replaceAll('\\', '/'))
  .filter((path) => path.endsWith('.ts') && !path.endsWith('.test.ts'))
  .filter((path) => !path.split('/').includes('__tests__'));

describe('Math.random guard', () => {
  it('scans the src/lib sources', () => {
    expect(sources).toContain('puzzles/rng.ts');
  });

  it('finds no Math.random outside tests', () => {
    const offenders = sources.filter((path) =>
      /Math\s*\.\s*random/.test(readFileSync(join(libDir, path), 'utf8')),
    );
    expect(offenders).toEqual([]);
  });
});
