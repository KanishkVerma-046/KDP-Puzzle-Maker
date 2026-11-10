// Post-build bundle check: run after `astro build` (`npm run check:bundle`, and in CI).
// For every HTML page in dist/, collects the scripts the page loads before any interaction
// (island components and renderers, module scripts, inline module imports, modulepreloads)
// and walks their static imports. Fails if that graph reaches pdf-lib, fontkit, the PDF
// worker or the cover template code: those load only when a file is asked for (dynamic
// `import()`, `new Worker(new URL(...))`). Chunks are recognised by what they contain, not
// by name (Rolldown names a chunk after any one of its modules, and moves code between
// chunks: T23 found its runtime helper in the pdf-lib chunk). Every signature must match at
// least one built chunk, so a renamed string fails the check instead of silently passing.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, posix, relative, sep } from 'node:path';

const dist = join(process.cwd(), 'dist');
if (!existsSync(dist)) {
  console.error('dist/ not found: run `npm run build` first.');
  process.exit(1);
}

/** What must stay off every page's first load, by a string only that code contains. */
const FORBIDDEN = [
  { name: 'pdf-lib', test: (code) => code.includes('PDFDocument') },
  { name: 'fontkit', test: (code) => code.includes('Unknown font format') },
  { name: 'the PDF worker', test: (_code, file) => /(^|\/)pdf\.worker[-.]/.test(file) },
  // src/lib/cover/template.ts (GUIDE_NOTE): the template layout every writer draws.
  { name: 'the cover template layout', test: (code) => code.includes('Guide only: hide or delete this layer') },
  // src/lib/cover/files.ts (templateFileName), bundled with src/lib/cover/export.ts.
  { name: 'the cover template export', test: (code) => code.includes('kdp-cover-template-') },
  // src/lib/cover/png.ts: our PNG encoder.
  { name: 'the cover PNG encoder', test: (code) => code.includes('IHDR') },
  // src/lib/pdf/cover-template.ts: the template PDF's subject line.
  { name: 'the cover template PDF', test: (code) => code.includes('Cover template: a design guide.') },
];

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* walk(path);
    else yield path;
  }
}

const toPublic = (file) => '/' + relative(dist, file).split(sep).join('/');
const decode = (s) => s.replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&amp;/g, '&');

const files = [...walk(dist)];
const scripts = new Map(); // public path → code
for (const file of files) if (file.endsWith('.js') || file.endsWith('.mjs')) scripts.set(toPublic(file), readFileSync(file, 'utf8'));

/** Which forbidden things a chunk holds. */
const holds = new Map();
for (const [path, code] of scripts) {
  const found = FORBIDDEN.filter((f) => f.test(code, path)).map((f) => f.name);
  if (found.length) holds.set(path, found);
}

let failed = false;
for (const f of FORBIDDEN) {
  if (![...holds.values()].some((names) => names.includes(f.name))) {
    console.error(`Signature for ${f.name} matches no built chunk: update FORBIDDEN in scripts/check-bundle.mjs.`);
    failed = true;
  }
}

/** Static import specifiers in a module: `import … from "x"`, `import "x"`, `export … from "x"`. Not `import("x")`. */
function staticImports(code) {
  const specs = [];
  // Built chunks import by path ("./x.js"); requiring the extension skips words in strings.
  const pattern = /(?:^|[;}\s])(?:import|export)\s*(?:[\w$*{},\s]+?\s*from\s*)?(["'`])([^"'`\s]+\.m?js)\1/g;
  for (const match of code.matchAll(pattern)) specs.push(match[2]);
  return specs;
}

function resolve(from, spec) {
  if (/^(https?:)?\/\//.test(spec)) return null; // external: CSP allows none for scripts anyway
  if (spec.startsWith('/')) return spec.split('?')[0];
  return posix.normalize(posix.join(posix.dirname(from), spec)).split('?')[0];
}

/** Every chunk an entry reaches through static imports, with the path that first reached it. */
function graph(entries) {
  const via = new Map();
  const queue = entries.map((entry) => [entry, null]);
  while (queue.length) {
    const [path, parent] = queue.shift();
    if (via.has(path)) continue;
    via.set(path, parent);
    const code = scripts.get(path);
    if (code === undefined) continue;
    for (const spec of staticImports(code)) {
      const target = resolve(path, spec);
      if (target && !via.has(target)) queue.push([target, path]);
    }
  }
  return via;
}

const chain = (via, path) => {
  const steps = [];
  for (let at = path; at; at = via.get(at)) steps.unshift(at);
  return steps.join(' → ');
};

let pages = 0;
let largest = { page: '', chunks: 0 };
const problems = [];
for (const file of files) {
  if (!file.endsWith('.html')) continue;
  pages++;
  const html = readFileSync(file, 'utf8');
  const page = toPublic(file);
  const entries = new Set();
  for (const [, url] of html.matchAll(/\b(?:component-url|renderer-url)="([^"]+)"/g)) entries.add(decode(url));
  for (const [tag] of html.matchAll(/<script\b[^>]*>/g)) {
    const src = tag.match(/\bsrc="([^"]+)"/);
    if (src) entries.add(decode(src[1]));
  }
  for (const [tag] of html.matchAll(/<link\b[^>]*>/g)) {
    if (!/\brel="modulepreload"/.test(tag)) continue;
    const href = tag.match(/\bhref="([^"]+)"/);
    if (href) entries.add(decode(href[1]));
  }
  // Inline module scripts: their static imports load with the page.
  for (const [, body] of html.matchAll(/<script\b[^>]*type="module"[^>]*>([\s\S]*?)<\/script>/g)) {
    for (const spec of staticImports(body)) {
      const target = resolve(page, spec);
      if (target) entries.add(target);
    }
  }
  const resolved = [...entries].map((entry) => resolve(page, entry)).filter(Boolean);
  const via = graph(resolved);
  if (via.size > largest.chunks) largest = { page, chunks: via.size };
  for (const path of via.keys()) {
    if (!scripts.has(path) && path.startsWith('/_astro/')) problems.push(`${page}: ${path} is not in dist/`);
    for (const name of holds.get(path) ?? []) problems.push(`${page} loads ${name} on view: ${chain(via, path)}`);
  }
}

for (const problem of problems) console.error(problem);
if (problems.length || failed) {
  console.error(`\nBundle check failed: ${problems.length} problem(s) on ${pages} pages.`);
  process.exit(1);
}
console.log(
  `Bundle check passed: ${pages} pages (largest first load ${largest.chunks} chunks, ${largest.page}); none loads ` +
    `${FORBIDDEN.map((f) => f.name).join(', ')} before a file is asked for.`,
);
