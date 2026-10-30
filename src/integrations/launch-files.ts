import { mkdir, writeFile } from 'node:fs/promises';
import type { AstroIntegration } from 'astro';
import { headersFile } from '../config/headers';
import { site } from '../config/site';
import { adsTxt, securityTxt } from '../config/well-known';

/**
 * Files Astro can't route (a leading underscore or dot) or that exist only in some configs,
 * written into dist/ after the build from site.ts: `_headers` (Cloudflare Pages),
 * `.well-known/security.txt`, and `ads.txt` only while `site.adsensePublisherId` is set.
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
      },
    },
  };
}
