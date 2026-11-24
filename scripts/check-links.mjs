// Internal link checker: run after `astro build` (`npm run check:links`, and in CI).
// Crawls every HTML page in dist/ and fails on any internal link, asset or #anchor that
// doesn't resolve, including our URLs inside an external link's query (Pinterest's share links). Links to routes marked 'planned' in src/config/nav.ts are listed as
// warnings instead (guide copy may link ahead); so is a 'planned' route that now exists.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const dist = join(root, 'dist');
// Node strips the types itself; nav.ts and site.ts have no imports, so they load without Vite.
const { allNavLinks } = await import(pathToFileURL(join(root, 'src/config/nav.ts')).href);
const { site } = await import(pathToFileURL(join(root, 'src/config/site.ts')).href);
const siteOrigin = new URL(site.url).origin;

const plannedPaths = new Set(
  allNavLinks.filter((link) => link.status === 'planned').map((link) => link.href.split('#')[0]),
);

if (!existsSync(dist)) {
  console.error('dist/ not found: run `npm run build` first.');
  process.exit(1);
}

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* walk(path);
    else yield path;
  }
}

/** dist/a/b.html → /a/b, dist/index.html → /, dist/guides/index.html → /guides. */
function routeOf(file) {
  const path = '/' + relative(dist, file).split(sep).join('/').replace(/\.html$/, '');
  if (path === '/index') return '/';
  return path.replace(/\/index$/, '');
}

// Numeric references too: ContactEmail writes its mailto: href as &#…; and &#x…; (obfuscated).
const decode = (s) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

/** The HTML file a public path is served from, or null. */
function fileFor(path) {
  if (path === '/') return join(dist, 'index.html');
  const base = join(dist, ...path.split('/').filter(Boolean));
  for (const candidate of [base, `${base}.html`, join(base, 'index.html')]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

const pages = new Map(); // route → { file, ids }
for (const file of walk(dist)) {
  if (!file.endsWith('.html')) continue;
  const html = readFileSync(file, 'utf8');
  const ids = new Set([...html.matchAll(/\sid="([^"]*)"/g)].map((m) => decode(m[1])));
  pages.set(routeOf(file), { file, html, ids });
}
const idsByFile = new Map([...pages.values()].map((p) => [p.file, p.ids]));

const failures = new Map(); // message → Set of source routes
const warnings = new Map();
const note = (map, message, from) => {
  if (!map.has(message)) map.set(message, new Set());
  map.get(message).add(from);
};

for (const [route, { html }] of pages) {
  // Script bodies (JSON-LD, inline JS) hold URLs that aren't links.
  const markup = html.replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/g, '$1');
  for (const [, attr, raw] of markup.matchAll(/\s(href|src)="([^"]*)"/g)) {
    const value = decode(raw).trim();
    if (!value || /^(mailto|tel|javascript|data|blob):/i.test(value)) continue;
    let url;
    try {
      url = new URL(value, `${siteOrigin}${route === '/' ? '/' : `${route}`}`);
    } catch {
      note(failures, `${attr}="${value}": not a valid URL`, route);
      continue;
    }
    if (url.origin !== siteOrigin) {
      // External links can carry our URLs in their query (Pinterest's share link: the page
      // and the pin image). Those must resolve like any link.
      for (const [name, param] of url.searchParams) {
        if (!param.startsWith(siteOrigin)) continue;
        const target = new URL(param);
        const file = fileFor(decodeURIComponent(target.pathname));
        const fragment = decodeURIComponent(target.hash.slice(1));
        if (!file) note(failures, `${target.pathname} (the ${name} of a link to ${url.host}): no such page or file`, route);
        else if (fragment && !idsByFile.get(file)?.has(fragment)) note(failures, `${target.pathname}#${fragment} (the ${name} of a link to ${url.host}): no element with id "${fragment}"`, route);
      }
      continue;
    }
    const path = decodeURIComponent(url.pathname);
    const shown = `${path}${url.hash}`;
    if (path !== '/' && path.endsWith('/')) {
      note(failures, `${shown}: trailing slash (links are written without one)`, route);
      continue;
    }
    const file = fileFor(path);
    if (!file) {
      if (plannedPaths.has(path)) note(warnings, `${shown}: planned route, not built yet`, route);
      else note(failures, `${shown}: no such page or file`, route);
      continue;
    }
    if (plannedPaths.has(path)) {
      note(warnings, `${path}: exists but is 'planned' in nav.ts (set it to 'live')`, route);
    }
    const fragment = decodeURIComponent(url.hash.slice(1));
    if (fragment && !idsByFile.get(file)?.has(fragment)) {
      note(failures, `${shown}: no element with id "${fragment}"`, route);
    }
  }
}

const list = (map) =>
  [...map]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([message, from]) => `  ${message}\n    from ${[...from].sort().join(', ')}`)
    .join('\n');

console.log(`Checked ${pages.size} pages in dist/.`);
if (warnings.size) console.log(`\nWarnings (${warnings.size}):\n${list(warnings)}`);
if (failures.size) {
  console.error(`\nBroken internal links (${failures.size}):\n${list(failures)}`);
  process.exit(1);
}
console.log('\nNo broken internal links.');
