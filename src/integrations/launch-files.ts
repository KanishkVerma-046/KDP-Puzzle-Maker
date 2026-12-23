import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import type { AstroIntegration } from 'astro';
import { headersFile } from '../config/headers';
import { SITEMAP_BUILT_INDEX, SITEMAP_BUILT_PAGES, SITEMAP_FILE, SITEMAP_FILENAME_BASE } from '../config/indexing';
import { site } from '../config/site';
import { adsTxt, indexNowKeyFile, securityTxt } from '../config/well-known';

/**
 * Files Astro can't route (a leading underscore or dot) or that exist only in some configs,
 * written into dist/ after the build from site.ts: `_headers` (Cloudflare Pages),
 * `.well-known/security.txt`, `ads.txt` only while `site.adsensePublisherId` is set, and the
 * IndexNow key file (`<key>.txt`) only while `site.indexNowKey` is set.
 * It also makes `sitemap.xml` the site's only sitemap: the sitemap integration writes an index
 * (`sitemap-index.xml`) and the page list (`sitemap-0.xml`), so the list becomes `sitemap.xml`
 * and both originals go. It must come after the sitemap integration in astro.config.mjs
 * (build:done hooks run in order). More than 45,000 URLs would split the list; that fails the build.
 */
export function launchFiles(): AstroIntegration {
  return {
    name: 'launch-files',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const write = async (path: string, text: string) => {
          const url = new URL(path, dir);
          await mkdir(new URL('.', url), { recursive: true });
          await writeFile(url, text);
          logger.info(`wrote ${path}`);
        };
        await write('_headers', headersFile());
        await write('.well-known/security.txt', securityTxt({ origin: site.url, email: site.owner.email, now: new Date() }));
        const ads = adsTxt(site.adsensePublisherId);
        if (ads) await write('ads.txt', ads);
        const indexNow = indexNowKeyFile(site.indexNowKey);
        if (indexNow) await write(indexNow.path, indexNow.text);
        const lists = (await readdir(dir)).filter((name) => name.startsWith(`${SITEMAP_FILENAME_BASE}-`) && name.endsWith('.xml') && name !== SITEMAP_BUILT_INDEX);
        if (lists.length !== 1 || lists[0] !== SITEMAP_BUILT_PAGES) {
          throw new Error(`expected one sitemap file (${SITEMAP_BUILT_PAGES}), found: ${lists.join(', ') || 'none'}`);
        }
        await write(SITEMAP_FILE, await readFile(new URL(SITEMAP_BUILT_PAGES, dir), 'utf8'));
        await rm(new URL(SITEMAP_BUILT_PAGES, dir));
        await rm(new URL(SITEMAP_BUILT_INDEX, dir), { force: true });
        logger.info(`published ${SITEMAP_BUILT_PAGES} as ${SITEMAP_FILE}; removed ${SITEMAP_BUILT_INDEX}`);
      },
    },
  };
}
