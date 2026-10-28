import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// The puzzle engines belong in the puzzle worker only. Code that ships in a page (islands,
// tool logic, the PDF fit checks, word list checks) imports engine values from leaf
// modules such as `@lib/puzzles/wordsearch/presets`, never from a barrel (`@lib/puzzles`,
// `@lib/puzzles/sudoku`) or a generator: top-level `Object.freeze` calls keep bundlers
// from dropping the engines a barrel re-exports. Type-only imports are erased and fine.
const srcDir = fileURLToPath(new URL('..', import.meta.url));
const PAGE_CODE = ['components', 'lib/tools', 'lib/pdf', 'lib/wordlists', 'lib/kdp', 'lib/book', 'config'];
/** Engine modules: the generators, solvers and raters, and the RNG they run on. */
const ENGINE_MODULE = /^@lib\/puzzles(\/(wordsearch|sudoku|maze))?(\/(index|generate|solver|rate|techniques|algorithms|solve|filler|verify|scan))?$|^@lib\/puzzles\/rng$/;

const sources = PAGE_CODE.flatMap((dir) =>
  readdirSync(join(srcDir, dir), { recursive: true, encoding: 'utf8' })
    .map((path) => `${dir}/${path.replaceAll('\\', '/')}`)
    .filter((path) => /\.(ts|tsx)$/.test(path) && !/\.test\.tsx?$/.test(path) && !path.includes('__tests__')),
);

/** Value imports (not `import type`) of engine modules in one file. */
function engineImports(code: string): string[] {
  return [...code.matchAll(/^import\s+(?!type\s)[^;]*?from\s+'([^']+)'/gms)].map((m) => m[1]!).filter((from) => ENGINE_MODULE.test(from));
}

describe('engine imports in page code', () => {
  it('scans the page code', () => {
    expect(sources).toContain('components/tools/wordsearch/state.ts');
    expect(sources).toContain('lib/pdf/maze.ts');
  });

  it('recognises value imports of the barrels and engines, not type imports or leaf modules', () => {
    expect(engineImports("import { DIRECTIONS } from '@lib/puzzles';")).toEqual(['@lib/puzzles']);
    expect(engineImports("import {\n  createRng,\n} from '@lib/puzzles/rng';")).toEqual(['@lib/puzzles/rng']);
    expect(engineImports("import { generateSudoku } from '@lib/puzzles/sudoku/generate';")).toEqual(['@lib/puzzles/sudoku/generate']);
    expect(engineImports("import type { SudokuResult } from '@lib/puzzles';")).toEqual([]);
    expect(engineImports("import { wordSearchPresets } from '@lib/puzzles/wordsearch/presets';")).toEqual([]);
  });

  it('finds none outside the worker side', () => {
    const offenders = sources.flatMap((path) => engineImports(readFileSync(join(srcDir, path), 'utf8')).map((from) => `${path}: ${from}`));
    expect(offenders).toEqual([]);
  });
});
