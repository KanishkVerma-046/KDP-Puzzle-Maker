import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * Colour is for the cover template only: KDP interiors and printables stay grayscale. The
 * writer refuses colour on interior pages at run time (page.test, cover-template.test);
 * this scan keeps template pages from being made, or the template writer from being
 * imported, anywhere else (page.ts and surface.ts define the colour types). node:fs, not
 * import.meta.glob (Vitest caches glob results).
 */

const ROOT = process.cwd();
const SRC = join(ROOT, 'src');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.(ts|tsx|astro|mdx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

const sources = files(SRC).map((path) => ({ path: relative(ROOT, path).replaceAll('\\', '/'), text: readFileSync(path, 'utf8') }));
const using = (pattern: RegExp) => sources.filter((f) => pattern.test(f.text)).map((f) => f.path).sort();

describe('template mode stays with the cover template', () => {
  it('only template-page.ts makes a template page', () => {
    expect(using(/new PdfPage\(.*'template'\)/)).toEqual(['src/lib/pdf/template-page.ts']);
  });

  it('only the cover template writer adds template pages', () => {
    expect(using(/\baddTemplatePage\(/)).toEqual(['src/lib/pdf/cover-template.ts', 'src/lib/pdf/template-page.ts']);
  });

  it('only the PDF worker host imports the template writer', () => {
    expect(using(/from '(?:@lib\/pdf|\.)\/cover-template'|import\('(?:@lib\/pdf|\.)\/cover-template'\)/)).toEqual(['src/lib/workers/pdf-host.ts']);
  });

  it('no interior renderer, book or printable code passes a colour', () => {
    const interior = sources.filter(
      (f) =>
        /^src\/lib\/(pdf|book|printables|workers)\//.test(f.path) &&
        !['src/lib/pdf/page.ts', 'src/lib/pdf/surface.ts', 'src/lib/pdf/template-page.ts', 'src/lib/pdf/cover-template.ts'].includes(f.path),
    );
    expect(interior.length).toBeGreaterThan(20);
    for (const f of interior.filter((f) => f.path !== 'src/lib/workers/pdf-host.ts')) expect(/\bfillColor\b|\bPdfColor\b|turn: 'clockwise'|@lib\/cover\b/.test(f.text), f.path).toBe(false);
  });
});
