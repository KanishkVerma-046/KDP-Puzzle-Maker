// Submits every sitemap URL to IndexNow (Bing, Yandex, Seznam, Naver and others share it).
// Run after a build and deploy: `npm run indexnow`. Reads dist/ (the sitemap index, its
// sitemaps and the key file the build writes from site.indexNowKey), checks the live key
// file matches, then POSTs the URLs in batches of up to 10,000 (the protocol's limit).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DIST = 'dist';
const ENDPOINT = 'https://api.indexnow.org/indexnow';
const BATCH = 10_000;

const locs = (xml) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim());
const fail = (message) => {
  console.error(`indexnow: ${message}`);
  process.exit(1);
};

let index;
try {
  index = readFileSync(join(DIST, 'sitemap.xml'), 'utf8');
} catch {
  fail('dist/sitemap.xml not found; run `npm run build` first.');
}

const urls = locs(index).flatMap((sitemap) => locs(readFileSync(join(DIST, new URL(sitemap).pathname), 'utf8')));
if (urls.length === 0) fail('the sitemap lists no URLs.');
const { host, origin } = new URL(urls[0]);
const foreign = urls.filter((url) => new URL(url).host !== host);
if (foreign.length > 0) fail(`every URL must be on ${host}; not: ${foreign.join(', ')}`);

const keyFile = readdirSync(DIST).find((name) => name.endsWith('.txt') && readFileSync(join(DIST, name), 'utf8') === name.slice(0, -4));
if (!keyFile) fail('no key file in dist/; set site.indexNowKey in src/config/site.ts and build.');
const key = keyFile.slice(0, -4);
const keyLocation = `${origin}/${keyFile}`;

const live = await fetch(keyLocation).then(async (r) => (r.ok ? (await r.text()).trim() : null), () => null);
if (live !== key) fail(`${keyLocation} does not serve the key yet; deploy first (\`npm run deploy\`).`);

console.log(`indexnow: submitting ${urls.length} URLs for ${host} (key file ${keyLocation})`);
for (let i = 0; i < urls.length; i += BATCH) {
  const urlList = urls.slice(i, i + BATCH);
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host, key, keyLocation, urlList }),
  });
  const body = (await response.text()).trim();
  // 200: accepted; 202: accepted, key check pending. Anything else is an error (400, 403, 422, 429).
  if (response.status !== 200 && response.status !== 202) fail(`HTTP ${response.status} ${body}`);
  console.log(`indexnow: HTTP ${response.status}, ${urlList.length} URLs accepted${body ? ` (${body})` : ''}`);
}
