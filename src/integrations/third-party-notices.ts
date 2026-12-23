import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';
import { NOTICES_FILE, noticesText, packageOfModule } from '../config/third-party';

/**
 * Writes the third-party licence notices into dist/ (src/config/third-party.ts). A Vite
 * plugin records the modules that end up in the browser's chunks, the workers' included.
 */
export function thirdPartyNotices(): AstroIntegration {
  const modules = new Set<string>();
  let root = '';
  const collect = () => ({
    name: 'collect-client-modules',
    generateBundle(this: { environment: { name: string } }, _options: unknown, bundle: object) {
      if (this.environment.name !== 'client') return;
      for (const chunk of Object.values(bundle) as { modules?: Record<string, { renderedLength: number }> }[]) {
        for (const [id, info] of Object.entries(chunk.modules ?? {})) if (info.renderedLength > 0) modules.add(id);
      }
    },
  });
  return {
    name: 'third-party-notices',
    hooks: {
      'astro:config:setup': ({ config, updateConfig }) => {
        root = fileURLToPath(config.root);
        updateConfig({ vite: { plugins: [collect()], worker: { plugins: () => [collect()] } } });
      },
      'astro:build:done': async ({ dir, logger }) => {
        const names = new Set([...modules].map((id) => packageOfModule(id)?.name));
        // fontkit and pako load only in the PDF worker: without them the workers went unseen.
        const missing = ['preact', 'pdf-lib', '@pdf-lib/fontkit', 'pako'].filter((name) => !names.has(name));
        if (missing.length) throw new Error(`third-party notices: the client bundle was not read (no ${missing.join(', ')})`);
        await writeFile(new URL(NOTICES_FILE, dir), noticesText(root, modules));
        logger.info(`wrote ${NOTICES_FILE} (packages in the client bundle: ${[...names].filter(Boolean).sort().join(', ')})`);
      },
    },
  };
}
