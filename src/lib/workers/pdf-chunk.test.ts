import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * The PDF worker chunk (pdf-lib, fontkit, the renderers and, since T15b, the engines and
 * the book export) must not load on any page until a PDF is requested. Islands live in
 * src/components; this walks their static value imports (type-only imports are erased,
 * dynamic `import()` and `new Worker(new URL(...))` load on demand) and fails if any
 * reaches the worker side.
 */
const SRC = join(process.cwd(), 'src');
const ALIASES: Record<string, string> = {
  '@lib/': join(SRC, 'lib/'),
  '@config/': join(SRC, 'config/'),
  '@components/': join(SRC, 'components/'),
  '@layouts/': join(SRC, 'layouts/'),
};
/** Modules only the PDF worker (or the main-thread fallback, loaded with import()) may reach. */
const WORKER_ONLY = [
  'lib/pdf/index.ts',
  'lib/pdf/document.ts',
  'lib/pdf/fontkit.ts',
  'lib/workers/pdf-host.ts',
  'lib/workers/pdf-fonts.ts',
  'lib/workers/book-export.ts',
  'lib/workers/run-job.ts',
  'lib/book/render.ts',
];

function resolveImport(from: string, spec: string): string | null {
  const path = spec.split('?')[0]!;
  const alias = Object.keys(ALIASES).find((a) => path.startsWith(a));
  const base = alias ? join(ALIASES[alias]!, path.slice(alias.length)) : path.startsWith('.') ? resolve(dirname(from), path) : null;
  if (!base) return null;
  if (/\.(json|css|astro|ttf|woff2|svg|png)$/.test(base)) return 'asset';
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts')]) {
    try {
      if (/\.tsx?$/.test(candidate)) {
        readFileSync(candidate);
        return candidate;
      }
    } catch {
      // try the next
    }
  }
  throw new Error(`Cannot resolve ${spec} from ${from}`);
}

/** Every file and package an entry reaches through static value imports. */
function reached(entries: readonly string[]): { files: Set<string>; packages: Set<string> } {
  const files = new Set<string>();
  const packages = new Set<string>();
  const visit = (file: string) => {
    if (files.has(file)) return;
    files.add(file);
    const code = readFileSync(file, 'utf8');
    for (const [, kind, spec] of code.matchAll(/^(?:import|export)\s+(type\s+)?(?:[^'"]*?from\s+)?'([^']+)'/gm)) {
      if (kind) continue;
      const target = resolveImport(file, spec!);
      if (target === null) packages.add(spec!);
      else if (target !== 'asset') visit(target);
    }
  };
  entries.forEach(visit);
  return { files, packages };
}

const islands = readdirSync(join(SRC, 'components'), { recursive: true, encoding: 'utf8' })
  .filter((path) => /\.(ts|tsx)$/.test(path) && !/\.test\.tsx?$/.test(path))
  .map((path) => join(SRC, 'components', path));

describe('the PDF worker chunk', () => {
  it('is reached by no island: no pdf-lib, fontkit, renderer, host, engines or book export', () => {
    const { files, packages } = reached(islands);
    const worker = [...files].map((f) => relative(SRC, f).replaceAll('\\', '/')).filter((f) => WORKER_ONLY.includes(f) || f.startsWith('lib/puzzles/') && /\/(generate|solver|rate|techniques|algorithms|filler|verify)\.ts$/.test(f));
    expect(worker).toEqual([]);
    expect([...packages].filter((p) => p.includes('pdf-lib'))).toEqual([]);
    // The walk does reach the client, so it would see a static import of the host.
    expect([...files].some((f) => f.endsWith(join('lib', 'workers', 'pdf-client.ts')))).toBe(true);
  });

  it('loads only on demand: the client starts the worker by URL and the fallback host with import()', () => {
    const client = readFileSync(join(SRC, 'lib/workers/pdf-client.ts'), 'utf8');
    expect(client).toMatch(/new Worker\(new URL\('\.\/pdf\.worker\.ts', import\.meta\.url\)/);
    expect(client).toMatch(/import\('\.\/pdf-host'\)/);
    expect(client).not.toMatch(/^import (?!type )[^;]*from '\.\/pdf-host'/m);
  });

  it('leaves the cover template to a click: no island reaches its code, which loads pdf-lib only for the PDF', () => {
    const rel = [...reached(islands).files].map((f) => relative(SRC, f).replaceAll('\\', '/'));
    expect(rel.filter((f) => f.startsWith('lib/cover/') || f === 'lib/pdf/cover-template.ts')).toEqual([]);
    const downloads = readFileSync(join(SRC, 'components/tools/shared/CoverTemplateDownloads.tsx'), 'utf8');
    expect(downloads).toMatch(/await import\('@lib\/cover\/export'\)/);
    // The export module itself reaches pdf-lib only through import().
    const { files, packages } = reached([join(SRC, 'lib/cover/export.ts')]);
    expect([...packages].filter((p) => p.includes('pdf-lib') || p.includes('fontkit'))).toEqual([]);
    expect([...files].map((f) => relative(SRC, f).replaceAll('\\', '/'))).not.toContain('lib/pdf/cover-template.ts');
  });

  it('holds the book export: the worker reaches the export pipeline, the engines and pdf-lib', () => {
    const { files, packages } = reached([join(SRC, 'lib/workers/pdf.worker.ts')]);
    const rel = [...files].map((f) => relative(SRC, f).replaceAll('\\', '/'));
    expect(rel).toEqual(expect.arrayContaining(['lib/workers/book-export.ts', 'lib/workers/run-job.ts', 'lib/book/render.ts', 'lib/puzzles/sudoku/generate.ts']));
    expect(packages).toContain('pdf-lib');
  });
});
