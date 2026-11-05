import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import fontkit from '@pdf-lib/fontkit';
import { Resvg } from '@resvg/resvg-js';
import type { AstroIntegration } from 'astro';
import { markParts } from '../config/brand';
import { OG_DRAWINGS, OG_MAX_BYTES, ogImagePath, type OgSvgSource } from '../config/og';
import { site } from '../config/site';
import { CARD, cardSvg, findSvg, lightTokens, normaliseFonts, pageHeading, wrapTitle } from '../lib/og/card';

/*
 * Open Graph images, made after the build from the built pages (src/config/og.ts). Every page
 * whose og:image is its own /og/<slug>.png gets one: its H1, its drawing, the site name and
 * address. Fonts are the OFL TTFs the PDF writer embeds. The build fails if a drawing is
 * missing, a heading doesn't fit, an image is over OG_MAX_BYTES, or a page points to an image
 * no page makes.
 */

const root = new URL('../../', import.meta.url);
const FONT_FILES = [
  'src/assets/fonts-pdf/geist/Geist-Regular.ttf',
  'src/assets/fonts-pdf/geist/Geist-Medium.ttf',
  'src/assets/fonts-pdf/geist/Geist-SemiBold.ttf',
  'src/assets/fonts-pdf/atkinson-hyperlegible/AtkinsonHyperlegible-Regular.ttf',
  'src/assets/fonts-pdf/atkinson-hyperlegible/AtkinsonHyperlegible-Bold.ttf',
].map((path) => fileURLToPath(new URL(path, root)));

const pathOfFile = (name: string) => (name === 'index.html' ? '/' : `/${name.replace(/\.html$/, '')}`);
const ogImageOf = (html: string) => /<meta property="og:image" content="([^"]+)"/.exec(html)?.[1] ?? null;

export function ogImages(): AstroIntegration {
  return {
    name: 'og-images',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        // Every built page, nested ones too (/printable-sudoku/easy is printable-sudoku/easy.html).
        const pages = new Map<string, string>();
        const files = (await readdir(dir, { recursive: true })).map((n) => n.replace(/\\/g, '/')).filter((n) => n.endsWith('.html'));
        for (const name of files.sort()) pages.set(pathOfFile(name), await readFile(new URL(name, dir), 'utf8'));
        const tokens = lightTokens(await readFile(new URL('src/styles/global.css', root), 'utf8'));
        const { body: mark } = markParts(await readFile(new URL('src/assets/brand/mark.svg', root), 'utf8'));
        const semibold = fontkit.create(await readFile(FONT_FILES[2]!));
        const measure = (line: string, size: number) =>
          (semibold.layout(line).advanceWidth / semibold.unitsPerEm) * size - size * 0.02 * Math.max(0, line.length - 1);
        const svgFrom = async (source: OgSvgSource) => {
          if ('file' in source) {
            const svg = await readFile(new URL(source.file.slice(1), dir), 'utf8').catch(() => null);
            if (!svg) throw new Error(`Open Graph: no built file ${source.file} (src/config/og.ts).`);
            return svg.replace(/^<\?xml[^>]*>\s*/, '');
          }
          const svg = findSvg(pages.get(source.page) ?? '', source.match);
          if (!svg) throw new Error(`Open Graph: no <svg> containing ${source.match} on ${source.page} (src/config/og.ts).`);
          return normaliseFonts(svg);
        };

        const made = new Set<string>();
        await mkdir(new URL('og/', dir), { recursive: true });
        for (const [path, html] of pages) {
          const own = ogImagePath(path);
          if (!ogImageOf(html)?.endsWith(own)) continue;
          const heading = pageHeading(html);
          if (!heading) throw new Error(`Open Graph: ${path} has no H1.`);
          const spec = OG_DRAWINGS[path];
          const svg = cardSvg({
            heading,
            title: wrapTitle(heading, measure, { width: CARD.textWidth, sizes: CARD.titleSizes, maxLines: CARD.titleMaxLines }),
            siteName: site.name,
            host: new URL(site.url).host,
            mark,
            tokens,
            drawing: spec ? { spec, svgs: await Promise.all(spec.kind === 'single' ? [svgFrom(spec.source)] : spec.sources.map(svgFrom)) } : null,
          });
          const png = new Resvg(svg, {
            font: { fontFiles: FONT_FILES, loadSystemFonts: false, defaultFontFamily: 'Geist' },
          })
            .render()
            .asPng();
          if (png.length > OG_MAX_BYTES) throw new Error(`Open Graph: ${own} is ${png.length} bytes, over ${OG_MAX_BYTES}.`);
          const file = new URL(own.slice(1), dir);
          await mkdir(new URL('./', file), { recursive: true });
          await writeFile(file, png);
          made.add(own);
        }
        for (const [path, html] of pages) {
          const image = ogImageOf(html);
          if (image && !made.has(new URL(image).pathname)) throw new Error(`Open Graph: ${path} points to ${image}, which no page makes.`);
        }
        logger.info(`made ${made.size} images in og/`);
      },
    },
  };
}
