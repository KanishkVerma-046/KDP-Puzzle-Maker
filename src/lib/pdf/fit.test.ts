import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * `@lib/pdf/fit` is what islands import, so it must not reach pdf-lib or fontkit (over
 * 500 KB gzipped). Walks its value imports (type-only imports are erased) through the
 * pdf, kdp and puzzles modules and lists every package it reaches.
 */
const SRC = join(process.cwd(), 'src');
const ALIASES: Record<string, string> = { '@lib/': join(SRC, 'lib/'), '@config/': join(SRC, 'config/') };

function resolveImport(from: string, spec: string): string | null {
  const alias = Object.keys(ALIASES).find((a) => spec.startsWith(a));
  const base = alias ? join(ALIASES[alias]!, spec.slice(alias.length)) : spec.startsWith('.') ? resolve(dirname(from), spec) : null;
  if (!base) return null;
  for (const candidate of [`${base}.ts`, join(base, 'index.ts')]) {
    try {
      readFileSync(candidate);
      return candidate;
    } catch {
      // try the next
    }
  }
  throw new Error(`Cannot resolve ${spec} from ${from}`);
}

function packagesReached(entry: string): Set<string> {
  const seen = new Set<string>();
  const packages = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    const code = readFileSync(file, 'utf8');
    for (const [, kind, spec] of code.matchAll(/^(?:import|export)\s+(type\s+)?[^'"]*?from\s+'([^']+)'/gm)) {
      if (kind) continue;
      const target = resolveImport(file, spec!);
      if (target) visit(target);
      else packages.add(spec!);
    }
  };
  visit(entry);
  return packages;
}

describe('@lib/pdf/fit', () => {
  it('reaches neither pdf-lib nor fontkit', () => {
    const packages = packagesReached(join(SRC, 'lib/pdf/fit.ts'));
    expect([...packages].filter((p) => p.includes('pdf-lib'))).toEqual([]);
  });

  it('the full entry does (so the walk finds them)', () => {
    const packages = packagesReached(join(SRC, 'lib/pdf/index.ts'));
    expect(packages).toContain('pdf-lib');
    expect(packages).toContain('@pdf-lib/fontkit');
  });
});
