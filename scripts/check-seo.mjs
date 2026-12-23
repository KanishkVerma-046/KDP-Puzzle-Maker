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
// keyword, but still may not use another row's. Exempt pages show no breadcrumbs and no
// BreadcrumbList (their label above the H1 stands in); every other sitemap page but the home
// page has both. Every built page carries the Amazon
// disclaimer in its footer, and no built page states a licence that contradicts
// src/config/licences.ts, and every JSON-LD block parses. Launch settings (src/config/site.ts) are checked against the build:
// each sitemap page's own Open Graph image (1200 × 630, under OG_MAX_BYTES, alt = its H1),
// noindex as the indexing switch says, robots.txt (its Sitemap line naming the built sitemap
// index, no Disallow covering a sitemap page or a page outside it that relies on noindex), the _headers file, ads.txt only with a
// publisher ID, security.txt, the manifest and icons, and the analytics beacon only with a
// token, and Google Tag Manager only with a container ID. Any problem fails the check.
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
// Node strips the types itself; these modules import nothing of ours (or only each other), so
// they load without Vite.
const load = (path) => import(pathToFileURL(join(root, path)).href);
const { licenceProblems } = await load('src/config/licences.ts');
const { AMAZON_DISCLAIMER: disclaimer, site } = await load('src/config/site.ts');
const { ERROR_PAGE, SITEMAP_FILENAME_BASE, SITEMAP_FILE, SITEMAP_BUILT_INDEX, SITEMAP_BUILT_PAGES, hiddenPaths, pageNoindex, robotsTxt } = await load('src/config/indexing.ts');
const { CLOUDFLARE_ANALYTICS, GOOGLE_TAG_MANAGER, headersFile } = await load('src/config/headers.ts');
const { OG_MAX_BYTES, OG_SIZE, ogImagePath } = await load('src/config/og.ts');
const origin = new URL(site.url).origin;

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
const sitemapXml = existsSync(join(dist, SITEMAP_FILE)) ? readFileSync(join(dist, SITEMAP_FILE), 'utf8') : '';
const paths = [...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => {
  const path = new URL(m[1]).pathname.replace(/\/$/, '');
  return path === '' ? '/' : path;
});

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
  const meta = (attr, name) => decode(new RegExp(`<meta ${attr}="${name}" content="([^"]*)"`).exec(head)?.[1] ?? '');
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
  // Breadcrumbs: none on About, Contact and the legal pages (exempt), on every other page but home.
  const crumbs = [html.includes('<nav aria-label="Breadcrumb"'), html.includes('"BreadcrumbList"')];
  if (row?.status === 'exempt' && crumbs.some(Boolean)) problems.push('breadcrumbs on a company or legal page (its label stands in)');
  if (row?.status === 'live' && path !== '/' && !crumbs.every(Boolean)) problems.push('no breadcrumbs, or no BreadcrumbList JSON-LD');
  // Social card: the page's own image, made from its H1.
  const image = new URL(ogImagePath(path), origin).href;
  if (meta('property', 'og:image') !== image) problems.push(`og:image is “${meta('property', 'og:image')}”, expected “${image}”`);
  else problems.push(...pngProblems(join(dist, ogImagePath(path))));
  if (h1s.length > 0 && text(meta('property', 'og:image:alt')) !== h1s[0]) {
    problems.push(`og:image:alt “${meta('property', 'og:image:alt')}” isn’t the H1`);
  }
  if (meta('property', 'og:title') !== title) problems.push('og:title differs from the <title>');
  if (meta('name', 'twitter:card') !== 'summary_large_image') problems.push('twitter:card isn’t summary_large_image');
  // The indexing switch: sitemap pages are noindex only before launch.
  const noindex = /<meta name="robots" content="noindex"/.test(head);
  if (noindex !== pageNoindex({ indexable: site.indexable, page: false })) {
    problems.push(noindex ? 'noindex, though the site is indexable' : 'indexable, though the site is noindex until launch');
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

/** Problems with an Open Graph PNG: missing, not 1200 × 630, or too heavy. */
function pngProblems(file) {
  if (!existsSync(file)) return [`no image at ${file}`];
  const png = readFileSync(file);
  const [width, height] = [png.readUInt32BE(16), png.readUInt32BE(20)];
  const problems = [];
  if (width !== OG_SIZE.width || height !== OG_SIZE.height) problems.push(`og image is ${width} × ${height}`);
  if (png.length > OG_MAX_BYTES) problems.push(`og image is ${png.length} bytes (at most ${OG_MAX_BYTES})`);
  return problems;
}

// Launch files, from site.ts.
const read = (path) => (existsSync(join(dist, path)) ? readFileSync(join(dist, path), 'utf8') : null);
const robots = read('robots.txt') ?? '';
if (robots !== robotsTxt({ origin })) errors.push('robots.txt isn’t robotsTxt() (src/config/indexing.ts)');
// The Sitemap line: once, naming sitemap.xml, the site's only sitemap (it lists the pages; no index).
const sitemapLines = [...robots.matchAll(/^Sitemap: (.*)$/gm)].map((m) => m[1]);
const strays = readdirSync(dist).filter((name) => name.startsWith(`${SITEMAP_FILENAME_BASE}-`) && name.endsWith('.xml'));
if (strays.length > 0) errors.push(`${strays.join(', ')} left in dist/: ${SITEMAP_FILE} must be the only sitemap (launchFiles moves ${SITEMAP_BUILT_PAGES} to it, removing ${SITEMAP_BUILT_INDEX})`);
if (sitemapLines.length !== 1 || sitemapLines[0] !== `${origin}/${SITEMAP_FILE}`) {
  errors.push(`robots.txt must name the sitemap once, as ${origin}/${SITEMAP_FILE}`);
}
if (paths.length === 0 || sitemapXml.includes('<sitemapindex')) {
  errors.push(`${SITEMAP_FILE} is missing, empty or an index: it must list the pages directly`);
}
if (read('_headers') !== headersFile()) errors.push('_headers isn’t headersFile() (src/config/headers.ts)');
if ((read('ads.txt') !== null) !== (site.adsensePublisherId !== null)) errors.push('ads.txt must exist exactly when site.adsensePublisherId is set');
if (!read('.well-known/security.txt')?.includes(`Canonical: ${origin}/.well-known/security.txt`)) {
  errors.push('security.txt is missing or names another host');
}
const manifest = JSON.parse(read('site.webmanifest') ?? '{}');
if (manifest.name !== site.name) errors.push('site.webmanifest isn’t named from site.ts');
for (const icon of ['favicon.svg', 'favicon.ico', 'apple-touch-icon.png', ...(manifest.icons ?? []).map((i) => i.src.slice(1))]) {
  if (!existsSync(join(dist, icon))) errors.push(`missing icon ${icon}`);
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

// On every built page (noindex ones too): the disclaimer, no style attribute, and no licence statement that
// contradicts src/config/licences.ts (the app AGPL-3.0, engines MIT, guides and word lists
// CC BY 4.0, generated puzzles free for any use).
// Nested pages too (/printable-sudoku/easy is printable-sudoku/easy.html).
const builtPages = readdirSync(dist, { recursive: true }).map((n) => String(n).replace(/\\/g, '/')).filter((n) => n.endsWith('.html'));
for (const name of builtPages.sort()) {
  const html = readFileSync(join(dist, name), 'utf8');
  if (!text(html).includes(disclaimer)) errors.push(`${name}: no Amazon disclaimer in the footer`);
  if (html.includes(CLOUDFLARE_ANALYTICS.beacon) !== (site.cloudflareAnalyticsToken !== null)) {
    errors.push(`${name}: the analytics beacon must load exactly when site.cloudflareAnalyticsToken is set`);
  }
  const gtm = site.googleTagManagerId;
  if (html.includes(GOOGLE_TAG_MANAGER.container) !== (gtm !== null) || (gtm !== null && !html.includes(`gtm.js?id=${gtm}"`))) {
    errors.push(`${name}: Google Tag Manager must load exactly when site.googleTagManagerId is set, with that ID`);
  }
  // Pages outside the sitemap (404, the style guide, a thin /guides) are always noindex.
  const path = name === 'index.html' ? '/' : `/${name.replace(/\.html$/, '')}`;
  if (!paths.includes(path) && !/<meta name="robots" content="noindex"/.test(html)) errors.push(`${name}: outside the sitemap but not noindex`);
  const body = html.slice(html.indexOf('<body'));
  // The CSP has no 'unsafe-inline' for styles: a style="…" attribute in server HTML is refused.
  if (/<[a-z][^>]*\sstyle=/i.test(body.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, ' '))) {
    errors.push(`${name}: a style="…" attribute in the server HTML, which the CSP refuses (set it through CSSOM)`);
  }
  for (const problem of licenceProblems(blockText(body))) errors.push(`${name}: licence statement ${problem}`);
  // Structured data that does not parse is ignored by search engines, without a word.
  for (const [, json] of html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    try {
      JSON.parse(json);
    } catch (error) {
      errors.push(`${name}: a JSON-LD block does not parse (${error.message})`);
    }
  }
}

// robots.txt hides no sitemap page and no page that relies on its noindex (all built pages but the error page).
const crawlable = [...new Set([...paths, ...builtPages.map((name) => (name === 'index.html' ? '/' : `/${name.replace(/\.html$/, '')}`))])];
for (const path of hiddenPaths(robots, crawlable.filter((path) => path !== ERROR_PAGE))) {
  errors.push(`robots.txt disallows ${path}, which ${paths.includes(path) ? 'is in the sitemap' : 'relies on its noindex'}`);
}

// Which page owns which lead keyword, with the measurements.
console.table(results);
if (errors.length > 0) {
  for (const error of errors) console.error(`error: ${error}`);
  process.exit(1);
}
console.log(`SEO check passed: ${paths.length} pages, ${leadOwner.size} lead keywords, each on one page.`);
