/**
 * Where the PDF fonts are served: Vite copies each TTF to dist/_astro with a hashed name.
 * Fetched only when a PDF is being made (fetchFonts), never on page load.
 */
import type { BuiltInFontId, FontBytes, PdfFontId } from '@lib/pdf';
import atkinsonBold from '../../assets/fonts-pdf/atkinson-hyperlegible/AtkinsonHyperlegible-Bold.ttf?url';
import atkinsonRegular from '../../assets/fonts-pdf/atkinson-hyperlegible/AtkinsonHyperlegible-Regular.ttf?url';
import geistMedium from '../../assets/fonts-pdf/geist/Geist-Medium.ttf?url';
import geistRegular from '../../assets/fonts-pdf/geist/Geist-Regular.ttf?url';
import geistSemibold from '../../assets/fonts-pdf/geist/Geist-SemiBold.ttf?url';

export const PDF_FONT_URLS: Record<BuiltInFontId, string> = {
  'geist-regular': geistRegular,
  'geist-medium': geistMedium,
  'geist-semibold': geistSemibold,
  'atkinson-regular': atkinsonRegular,
  'atkinson-bold': atkinsonBold,
};

const cache = new Map<PdfFontId, Promise<ArrayBuffer>>();

/** The fonts' bytes, each fetched once per worker (the HTTP cache covers later visits). */
export async function fetchFonts(ids: readonly PdfFontId[]): Promise<FontBytes> {
  const entries = await Promise.all(
    ids.map(async (id) => {
      let bytes = cache.get(id);
      if (!bytes) {
        const url = PDF_FONT_URLS[id as BuiltInFontId];
        bytes = fetch(url).then((r) => {
          if (!r.ok) throw new Error(`${url} answered ${r.status}`);
          return r.arrayBuffer();
        });
        bytes.catch(() => cache.delete(id));
        cache.set(id, bytes);
      }
      return [id, await bytes] as const;
    }),
  );
  return Object.fromEntries(entries);
}
