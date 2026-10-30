// On-page SEO check: run after `astro build` (`npm run check:seo`, and in CI). Rules and the
// page-by-keyword table: docs/seo-map.md. Every page in the sitemap must have one H1, a
// <title> of at most TITLE_MAX characters (src/layouts/page-title.ts), a meta description of
// 120 to 160 characters and a canonical URL, with no title or description shared by two
// pages, and link to at least two other pages in the sitemap from its main content (header,
// footer, breadcrumbs, contents and related-tool cards don't count). Each live row of the SEO
// map must have its lead keyword in the page's title and H1 (case-insensitive), no two live
// rows share a lead, and no title or H1 holds another row's lead keyword unless it sits inside
// the page's own (the home page's "create low content books for free" holds the planned
// guide's "low content books"). Rows marked exempt (About, the legal pages) need no lead
// keyword, but still may not use another row's. Every built page carries the Amazon
// disclaimer in its footer, and no built page states a licence that contradicts
// src/config/licences.ts. Any problem fails the check.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const DESCRIPTION = { min: 120, max: 160 };
const MIN_LINKS = 2;

const root = process.cwd();
const dist = join(root, 'dist');
if (!existsSync(dist)) {
  console.error('dist/ not found: run `npm run build` first.');
  process.exit(1);
}

const TITLE_MAX = Number(/TITLE_MAX = (\d+)/.exec(readFileSync(join(root, 'src/layouts/page-title.ts'), 'utf8'))[1]);
const siteTs = readFileSync(join(root, 'src/config/site.ts'), 'utf8');
const origin = new URL(/\burl: '([^']+)'/.exec(siteTs)[1]).origin;
const disclaimer = /AMAZON_DISCLAIMER =\s*'([^']+)'/.exec(siteTs)[1];
// Node strips the types itself; licences.ts has no imports, so it loads without Vite.
const { licenceProblems } = await import(pathToFileURL(join(root, 'src/config/licences.ts')).href);

const decode = (s) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;|&#160;|&#xa0;/gi, ' ')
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
const pageRows = rows.filter((row) => !row.slug.includes('#'));
/** Rows with a lead keyword: every status but exempt. */
const leadRows = pageRows.filter((row) => row.status !== 'exempt');
const rowFor = new Map(pageRows.map((row) => [row.slug, row]));

/**
 * Pages linked from the main content: links inside <main>, less the breadcrumbs and contents
 * (<nav>) and the related-tool cards (`data-related`), to pages in the sitemap other than `self`.
 */
function linkedPages(html, self) {
  const main = /<main\b[^>]*>([\s\S]*)<\/main>/.exec(html)?.[1] ?? '';
  const copy = main.replace(/<nav\b[\s\S]*?<\/nav>/g, '').replace(/<ul\b[^>]*\bdata-related[\s\S]*?<\/ul>/g, '');
  const targets = new Set();
  for (const [, href] of copy.matchAll(/<a\b[^>]*?\shref="([^"]+)"/g)) {
    const url = new URL(decode(href), new URL(self, origin));
    if (url.origin !== origin) continue;
    const path = url.pathname.replace(/\/$/, '') || '/';
    if (path !== self && paths.includes(path)) targets.add(path);
  }
  return targets;
}

const errors = [];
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
  if (title.length > TITLE_MAX) problems.push(`title is ${title.length} characters (at most ${TITLE_MAX}): “${title}”`);
  if (description.length < DESCRIPTION.min || description.length > DESCRIPTION.max) {
    problems.push(`meta description is ${description.length} characters (${DESCRIPTION.min}–${DESCRIPTION.max})`);
  }
  const expected = new URL(path, origin).href;
  if (canonical !== expected) problems.push(`canonical is “${canonical}”, expected “${expected}”`);
  if (!row) problems.push('no row in docs/seo-map.md');
  else if (row.status !== 'live' && row.status !== 'exempt') {
    problems.push(`docs/seo-map.md says “${row.status}”, but the page is in the sitemap`);
  } else {
    const lead = row.status === 'live' ? fold(row.lead) : null;
    if (lead !== null) {
      if (!fold(title).includes(lead)) problems.push(`title lacks the lead keyword “${row.lead}”`);
      if (h1s.length > 0 && !fold(h1s[0]).includes(lead)) problems.push(`H1 lacks the lead keyword “${row.lead}”`);
    }
    // Cannibalisation: another page's lead keyword in this title or H1, outside this page's own.
    for (const other of leadRows) {
      const theirs = fold(other.lead);
      if (other === row || lead?.includes(theirs)) continue;
      for (const [kind, value] of [['title', title], ['H1', h1s[0] ?? '']]) {
        if (fold(value).includes(theirs)) problems.push(`${kind} uses “${other.lead}”, the lead keyword of ${other.slug}`);
      }
    }
  }
  const links = linkedPages(html, path);
  if (links.size < MIN_LINKS) {
    problems.push(`main content links to ${links.size} other page(s), needs ${MIN_LINKS}: ${[...links].join(', ') || 'none'}`);
  }

  for (const [kind, value] of [['title', title], ['description', description]]) {
    const other = seen[kind].get(value);
    if (other) problems.push(`same ${kind} as ${other}`);
    else seen[kind].set(value, path);
  }

  for (const problem of problems) errors.push(`${path}: ${problem}`);
  results.push({ path, lead: row?.lead ?? '', status: problems.length === 0 ? 'pass' : 'FAIL', title: title.length, description: description.length, links: links.size });
}

// Live and exempt rows must be real pages in the sitemap; live ones each with a lead keyword of its own.
const leadOwner = new Map();
for (const row of rowFor.values()) {
  if (row.status !== 'live' && row.status !== 'exempt') continue;
  if (!paths.includes(row.slug)) errors.push(`docs/seo-map.md: ${row.slug} is ${row.status} but not in the sitemap`);
  if (row.status === 'exempt') continue;
  const owner = leadOwner.get(fold(row.lead));
  if (owner) errors.push(`docs/seo-map.md: ${row.slug} and ${owner} both lead with “${row.lead}”`);
  else leadOwner.set(fold(row.lead), row.slug);
}

/** A page's visible text, a line per block (paragraph, list item, heading, table row), for the licence check. */
const blockText = (html) =>
  decode(
    html
      .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/<\/(?:p|li|h[1-6]|tr|dd|dt|caption|figcaption|summary)>/g, '\n')
      .replace(/<[^>]+>/g, ' '),
  );

// On every built page (noindex ones too): the disclaimer, and no licence statement that
// contradicts src/config/licences.ts (the app AGPL-3.0, engines MIT, guides and word lists
// CC BY 4.0, generated puzzles free for any use).
for (const name of readdirSync(dist).filter((n) => n.endsWith('.html'))) {
  const html = readFileSync(join(dist, name), 'utf8');
  if (!text(html).includes(disclaimer)) errors.push(`${name}: no Amazon disclaimer in the footer`);
  const body = html.slice(html.indexOf('<body'));
  for (const problem of licenceProblems(blockText(body))) errors.push(`${name}: licence statement ${problem}`);
}

// Which page owns which lead keyword, with the measurements.
console.table(results);
if (errors.length > 0) {
  for (const error of errors) console.error(`error: ${error}`);
  process.exit(1);
}
console.log(`SEO check passed: ${paths.length} pages, ${leadOwner.size} lead keywords, each on one page.`);
