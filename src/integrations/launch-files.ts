import { mkdir, rename, writeFile } from 'node:fs/promises';
import type { AstroIntegration } from 'astro';
import { headersFile } from '../config/headers';
import { SITEMAP_INDEX, SITEMAP_INDEX_BUILT } from '../config/indexing';
import { site } from '../config/site';
import { adsTxt, indexNowKeyFile, securityTxt } from '../config/well-known';

/**
 * Files Astro can't route (a leading underscore or dot) or that exist only in some configs,
 * written into dist/ after the build from site.ts: `_headers` (Cloudflare Pages),
 * `.well-known/security.txt`, `ads.txt` only while `site.adsensePublisherId` is set, and the
 * IndexNow key file (`<key>.txt`) only while `site.indexNowKey` is set.
 * It also renames the sitemap index (`sitemap-index.xml`) to `sitemap.xml`, so it must come
 * after the sitemap integration in astro.config.mjs (build:done hooks run in order).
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
        await rename(new URL(SITEMAP_INDEX_BUILT, dir), new URL(SITEMAP_INDEX, dir));
        logger.info(`renamed ${SITEMAP_INDEX_BUILT} to ${SITEMAP_INDEX}`);
      },
    },
  };
}
