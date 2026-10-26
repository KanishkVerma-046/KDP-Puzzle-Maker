import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// UI copy uses curly apostrophes (’), never straight ones. Scans the sources that hold
// copy: components, content, layouts, pages and the tool logic that writes result text.
// Code is stripped first (comments, <style> and <script> blocks, imports, MDX code spans
// and fences), then any straight apostrophe inside a word is reported: "don't", "KDP's",
// "{name}'s". Quote characters that delimit strings or attribute values never sit between
// two letters, so they are not matched; visible attribute text (hint, title) is copy and
// is checked. Reads files from disk, like the Math.random guard.
const srcDir = fileURLToPath(new URL('..', import.meta.url));
const DIRS = ['components', 'content', 'layouts', 'pages', 'lib/tools'];
const EXTENSIONS = /\.(tsx?|astro|mdx)$/;

const sources = DIRS.flatMap((dir) =>
  readdirSync(join(srcDir, dir), { recursive: true, encoding: 'utf8' })
    .map((path) => `${dir}/${path.replaceAll('\\', '/')}`)
    .filter((path) => EXTENSIONS.test(path) && !/\.test\.tsx?$/.test(path)),
);

/** The file with its code removed, keeping line breaks so line numbers still match. */
function stripCode(text: string, path: string): string {
  const blank = (match: string) => match.replace(/[^\n]/g, ' ');
  let out = text
    .replace(/\/\*[\s\S]*?\*\//g, blank)
    .replace(/<!--[\s\S]*?-->/g, blank)
    .replace(/<(style|script)\b[\s\S]*?<\/\1>/g, blank)
    .replace(/(^|\s)\/\/.*$/gm, (match, lead: string) => lead + blank(match.slice(lead.length)))
    .replace(/^\s*(import|export)\b.*$/gm, blank);
  if (path.endsWith('.mdx')) out = out.replace(/```[\s\S]*?```/g, blank).replace(/`[^`\n]*`/g, blank);
  return out;
}

/** "path:line: text" for every straight apostrophe inside a word. */
function straightApostrophes(text: string, path: string): string[] {
  return stripCode(text, path)
    .split('\n')
    .flatMap((line, i) => (/[\p{L}\p{N}}]\\?'\p{L}/u.test(line) ? [`${path}:${i + 1}: ${line.trim()}`] : []));
}

describe('curly apostrophes in UI copy', () => {
  it('scans the copy sources', () => {
    expect(sources).toContain('content/guides/kdp-trim-sizes.mdx');
    expect(sources).toContain('components/tools/spine/SpineSettings.tsx');
  });

  it('flags straight apostrophes in copy but not in code', () => {
    const tsx = [
      '// a comment that isn\'t copy',
      "import { x } from '@lib/kdp';",
      "const a = cx('flex', 'gap-2');",
      '<Field hint="The trim doesn\'t change it" />',
      "message: `${trim.label} isn't available`",
      '<p>{trim.label}\'s limits</p>',
    ].join('\n');
    expect(straightApostrophes(tsx, 'x.tsx').map((line) => line.split(':')[1])).toEqual(['4', '5', '6']);
    expect(straightApostrophes('Use `KDP\'s` code\n```\nit\'s\n```\nKDP’s fine', 'x.mdx')).toEqual([]);
  });

  it('finds none in the sources', () => {
    const offenders = sources.flatMap((path) => straightApostrophes(readFileSync(join(srcDir, path), 'utf8'), path));
    expect(offenders).toEqual([]);
  });
});
