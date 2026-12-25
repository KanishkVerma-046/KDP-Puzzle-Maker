/*
 * The third-party licence notices published at /third-party-licences.txt: the licence files
 * of the packages whose code reaches the browser, the notices written inside their bundled
 * sources, and the fonts' and icons' notices. Every licence text is copied from a file.
 * Used by src/integrations/third-party-notices.ts at build time (Node only, relative imports).
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';

export const NOTICES_FILE = 'third-party-licences.txt';

/** Runtime dependencies whose code, and that of their own dependencies, reaches the browser. */
export const CLIENT_DEPENDENCIES = ['@pdf-lib/fontkit', '@preact/signals', 'pdf-lib', 'preact'] as const;

/** Build tools that leave a little code of their own in the output (island runtime, helpers, CSS). */
export const SHIPPED_TOOLING = ['@astrojs/preact', 'astro', 'rolldown', 'tailwindcss', 'vite'] as const;

/** Runtime dependencies in package.json that only run during the build. */
export const BUILD_ONLY_DEPENDENCIES = [
  '@astrojs/markdown-satteri',
  '@astrojs/mdx',
  '@astrojs/sitemap',
  '@resvg/resvg-js',
  '@tailwindcss/vite',
  'satteri',
] as const;

/*
 * fontkit's published file contains these libraries, and the package ships no licence file
 * for itself or for them. Recognised from its code; names as in its package.json where listed.
 */
const INSIDE_FONTKIT = [
  'base64-arraybuffer', 'base64-js', 'brotli', 'buffer', 'clone', 'deep-equal', 'dfa', 'events', 'iconv-lite',
  'ieee754', 'inherits', 'readable-stream', 'restructure', 'string_decoder', 'tiny-inflate', 'unicode-properties',
  'unicode-trie',
];

const FONT_LICENCES = [
  ['Geist and Geist Mono (web)', 'src/assets/fonts/OFL.txt'],
  ['Geist (PDF files)', 'src/assets/fonts-pdf/geist/OFL.txt'],
  ['Atkinson Hyperlegible (large print preview)', 'src/assets/fonts/atkinson-hyperlegible/OFL.txt'],
  ['Atkinson Hyperlegible (PDF files)', 'src/assets/fonts-pdf/atkinson-hyperlegible/OFL.txt'],
] as const;

export interface ThirdParty {
  name: string;
  version: string;
  dir: string;
  licence: string;
  author: string;
  dependencies: string[];
}

const slashes = (path: string) => path.replace(/\\/g, '/');
const readText = (path: string) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n').trim();

/** The package a bundled module comes from, or null for our own code. */
export function packageOfModule(id: string): { name: string; dir?: string } | null {
  const path = slashes(id.replace(/^\0/, '')).split('?')[0]!;
  const match = path.match(/^(.*\/node_modules\/)((?:@[^/]+\/)?[^/]+)\//);
  if (match) return { name: match[2]!, dir: `${match[1]}${match[2]}` };
  const virtual = path.match(/^(vite|rolldown)\//);
  return virtual ? { name: virtual[1]! } : null;
}

/** Where Node would find `name` from the folder `from`. */
function findPackage(name: string, from: string, root: string): string {
  for (let at = from; ; at = at.slice(0, at.lastIndexOf('/'))) {
    const dir = `${at}/node_modules/${name}`;
    if (existsSync(`${dir}/package.json`)) return dir;
    if (at.length <= root.length) throw new Error(`third-party notices: ${name} is not installed`);
  }
}

function readPackage(dir: string): ThirdParty {
  const json = JSON.parse(readFileSync(`${dir}/package.json`, 'utf8'));
  const author = typeof json.author === 'string' ? json.author : json.author?.name;
  return {
    name: json.name,
    version: json.version,
    dir,
    licence: json.license ?? 'not declared',
    author: author ?? 'not declared',
    dependencies: Object.keys(json.dependencies ?? {}),
  };
}

const cleanRoot = (root: string) => slashes(root).replace(/\/$/, '');

/** What is listed whatever the bundle holds: the client dependencies' closure and the tooling. */
export function declaredPackages(root: string): ThirdParty[] {
  const base = cleanRoot(root);
  const found = new Map<string, ThirdParty>();
  const add = (name: string, from: string, deep: boolean) => {
    const dir = findPackage(name, from, base);
    if (found.has(dir)) return;
    const pkg = readPackage(dir);
    found.set(dir, pkg);
    if (deep) for (const dependency of pkg.dependencies) add(dependency, dir, true);
  };
  for (const name of CLIENT_DEPENDENCIES) add(name, base, true);
  for (const name of SHIPPED_TOOLING) add(name, base, false);
  return [...found.values()];
}

/** The comments in a source file that carry a copyright or licence notice, as written there. */
export function licenceComments(source: string): string[] {
  const comments = source.replace(/\r\n/g, '\n').match(/^[ \t]*\/\*[\s\S]*?\*\/|^[ \t]*\/\/.*(?:\n[ \t]*\/\/.*)*/gm) ?? [];
  return comments.filter((comment) => /copyright (\(c\)|©|\d{4}|joyent)|\(C\) \d{4}|licensed under|MIT licen[sc]e/i.test(comment));
}

function licenceFiles(dir: string): [string, string][] {
  return readdirSync(dir)
    .filter((file) => /^(licen[sc]e|copying|notice|copyrightnotice|third-party-licen[sc]e)/i.test(file))
    .sort()
    .map((file) => {
      // Vite's file goes on to list what its Node code bundles; none of that is shipped.
      const text = readText(`${dir}/${file}`).split('\n# Licenses of bundled dependencies')[0]!.trim();
      return [file, text];
    });
}

/**
 * The whole notices file. `modules` are the ids of the modules in the client bundle: they add
 * any package not declared above, and the notices inside each bundled source file.
 */
export function noticesText(root: string, modules: Iterable<string> = []): string {
  const base = cleanRoot(root);
  const packages = new Map(declaredPackages(base).map((pkg) => [`${pkg.name} ${pkg.version}`, pkg]));
  const comments = new Map<string, Map<string, string>>();
  for (const id of [...modules].sort()) {
    const owner = packageOfModule(id);
    if (!owner) continue;
    const pkg = readPackage(owner.dir ?? findPackage(owner.name, base, base));
    const key = `${pkg.name} ${pkg.version}`;
    if (!packages.has(key)) packages.set(key, pkg);
    const file = slashes(id.replace(/^\0/, '')).split('?')[0]!;
    if (!owner.dir || !existsSync(file)) continue;
    const found = comments.get(key) ?? new Map<string, string>();
    for (const comment of licenceComments(readFileSync(file, 'utf8'))) found.set(comment.replace(/\s+/g, ''), comment);
    if (found.size) comments.set(key, found);
  }

  const out = [
    'Third-party licences',
    'Notices for the other people’s software, fonts and icons that this website sends to your browser.',
    'Each licence text below is copied from a file in the package or in this site’s source.',
  ];
  const section = (title: string) => out.push('', '='.repeat(78), title);
  for (const [key, pkg] of [...packages].sort(([a], [b]) => a.localeCompare(b, 'en'))) {
    section(key);
    out.push(`Declared licence: ${pkg.licence}`, `Author: ${pkg.author}`);
    const files = licenceFiles(pkg.dir);
    if (!files.length) out.push('This package ships no licence file.');
    if (pkg.name === '@pdf-lib/fontkit') {
      out.push(
        `Its published file also contains code from these libraries, with no licence file for them: ${INSIDE_FONTKIT.join(', ')}.`,
        'The notices that are written in that code are copied below.',
      );
    }
    for (const [file, text] of files) out.push('', `--- ${file} ---`, text);
    for (const comment of comments.get(key)?.values() ?? []) out.push('', '--- notice in a bundled source file ---', comment);
  }

  section('Apache License 2.0, referred to by notices above (full text, from the typescript package)');
  out.push('', readText(`${findPackage('typescript', base, base)}/LICENSE.txt`));

  section('Icons');
  out.push('', readText(`${base}/src/components/ui/Icon.tsx`).match(/^\/\*\*[\s\S]*?\*\//)![0]);
  // The icons are copied by hand from lucide-static (a dev dependency pinned to that version).
  out.push('', '--- lucide-static LICENSE ---', readText(`${findPackage('lucide-static', base, base)}/LICENSE`));

  section('Fonts (SIL Open Font License)');
  const fonts = new Map<string, string[]>();
  for (const [label, file] of FONT_LICENCES) {
    const text = readText(`${base}/${file}`);
    fonts.set(text, [...(fonts.get(text) ?? []), label]);
  }
  for (const [text, labels] of fonts) out.push('', `--- ${labels.join('; ')} ---`, text);
  return `${out.join('\n')}\n`;
}
