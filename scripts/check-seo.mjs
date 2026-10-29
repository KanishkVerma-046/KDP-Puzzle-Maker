// On-page SEO check: run after `astro build` (`npm run check:seo`, and in CI). Rules and the
// page-by-keyword table: docs/seo-map.md. Every page in the sitemap must have one H1, a
// <title> under 60 characters, a meta description of 120 to 160 characters and a canonical
// URL, with no title or description shared by two pages. Each live row of the SEO map must
// have its lead keyword in the page's title and H1 (case-insensitive). Every built page
// carries the Amazon disclaimer in its footer.
//
// Pages still waiting for their on-page pass are listed in PENDING with the task that does
// it: their problems print as warnings. A pending page with no problems fails the check, so
// the list only shrinks.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const PENDING = new Map([
  ['/word-search-maker', 'T17'],
  ['/sudoku-generator', 'T17'],
  ['/maze-generator', 'T17'],
  ['/kdp-cover-calculator', 'T17'],
  ['/kdp-spine-calculator', 'T17'],
  ['/kdp-calculators', 'T17'],
  ['/kdp-trim-sizes', 'T17'],
]);

const TITLE_MAX = 59;
const DESCRIPTION = { min: 120, max: 160 };

const root = process.cwd();
const dist = join(root, 'dist');
if (!existsSync(dist)) {
  console.error('dist/ not found: run `npm run build` first.');
  process.exit(1);
}

const siteTs = readFileSync(join(root, 'src/config/site.ts'), 'utf8');
const origin = new URL(/\burl: '([^']+)'/.exec(siteTs)[1]).origin;
const disclaimer = /AMAZON_DISCLAIMER =\s*'([^']+)'/.exec(siteTs)[1];

const decode = (s) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;|&#160;|&#xa0;/gi, ' ')
    .replace(/&amp;/g, '&');
/** Plain text: tags out, entities decoded, every kind of space one space. */
const text = (html) => decode(html.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
const fold = (s) => s.toLowerCase().replace(/\s+/g, ' ');

/** "/" → dist/index.html, "/book-builder" → dist/book-builder.html. */
const fileOf = (path) => join(dist, path === '/' ? 'index.html' : `${path.slice(1)}.html`);

// The pages search engines will see: the sitemap's.
const sitemaps = readdirSync(dist).filter((name) => /^sitemap-\d+\.xml$/.test(name));
const paths = sitemaps.flatMap((name) =>
  [...readFileSync(join(dist, name), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => {
    const path = new URL(m[1]).pathname.replace(/\/$/, '');
    return path === '' ? '/' : path;
  }),
);

// The SEO map's rows: | `slug` | lead | secondary | status | task | notes |
const rows = readFileSync(join(root, 'docs/seo-map.md'), 'utf8')
  .split('\n')
  .filter((line) => line.startsWith('| `'))
  .map((line) => {
    const cells = line.split(' | ').map((cell) => cell.replace(/^\|\s*|\s*\|$/g, '').trim());
    return { slug: cells[0].replace(/`/g, ''), lead: cells[1], status: cells[3] };
  });
const rowFor = new Map(rows.filter((row) => !row.slug.includes('#')).map((row) => [row.slug, row]));

const errors = [];
const warnings = [];
const seen = { title: new Map(), description: new Map() };
const results = [];

for (const path of paths) {
  const html = readFileSync(fileOf(path), 'utf8');
  const head = html.slice(0, html.indexOf('</head>'));
  const title = text(/<title>([\s\S]*?)<\/title>/.exec(head)?.[1] ?? '');
  const description = decode(/<meta name="description" content="([^"]*)"/.exec(head)?.[1] ?? '');
  const canonical = /<link rel="canonical" href="([^"]*)"/.exec(head)?.[1] ?? '';
  const h1s = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => text(m[1]));
  const row = rowFor.get(path);
  const problems = [];

  if (h1s.length !== 1) problems.push(`${h1s.length} H1s (needs exactly one)`);
  if (title.length > TITLE_MAX) problems.push(`title is ${title.length} characters (under 60): “${title}”`);
  if (description.length < DESCRIPTION.min || description.length > DESCRIPTION.max) {
    problems.push(`meta description is ${description.length} characters (${DESCRIPTION.min}–${DESCRIPTION.max})`);
  }
  const expected = new URL(path, origin).href;
  if (canonical !== expected) problems.push(`canonical is “${canonical}”, expected “${expected}”`);
  if (!row) problems.push('no row in docs/seo-map.md');
  else if (row.status !== 'live') problems.push(`docs/seo-map.md says “${row.status}”, but the page is in the sitemap`);
  else {
    const lead = fold(row.lead);
    if (!fold(title).includes(lead)) problems.push(`title lacks the lead keyword “${row.lead}”`);
    if (h1s.length > 0 && !fold(h1s[0]).includes(lead)) problems.push(`H1 lacks the lead keyword “${row.lead}”`);
  }

  // Duplicates are always errors: two pages competing for one title can't wait for a task.
  for (const [kind, value] of [['title', title], ['description', description]]) {
    const other = seen[kind].get(value);
    if (other) errors.push(`${path}: same ${kind} as ${other}`);
    else seen[kind].set(value, path);
  }

  const task = PENDING.get(path);
  if (task && problems.length === 0) errors.push(`${path}: passes every check now; remove it from PENDING in scripts/check-seo.mjs`);
  for (const problem of problems) (task ? warnings : errors).push(`${path}: ${problem}${task ? ` (pending ${task})` : ''}`);
  results.push({ path, status: problems.length === 0 ? 'pass' : task ? `pending ${task}` : 'FAIL', title: title.length, description: description.length });
}

// Live rows must be real pages in the sitemap.
for (const row of rowFor.values()) {
  if (row.status === 'live' && !paths.includes(row.slug)) errors.push(`docs/seo-map.md: ${row.slug} is live but not in the sitemap`);
}
for (const path of PENDING.keys()) {
  if (!paths.includes(path)) errors.push(`PENDING lists ${path}, which isn’t in the sitemap`);
}

// The disclaimer on every built page (noindex ones too).
for (const name of readdirSync(dist).filter((n) => n.endsWith('.html'))) {
  if (!text(readFileSync(join(dist, name), 'utf8')).includes(disclaimer)) errors.push(`${name}: no Amazon disclaimer in the footer`);
}

console.table(results);
for (const warning of warnings) console.warn(`warning: ${warning}`);
if (errors.length > 0) {
  for (const error of errors) console.error(`error: ${error}`);
  process.exit(1);
}
console.log(`SEO check passed: ${paths.length} pages, ${paths.length - PENDING.size} complete, ${PENDING.size} pending (${warnings.length} warnings).`);
