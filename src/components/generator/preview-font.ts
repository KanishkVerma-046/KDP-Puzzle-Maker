import regularUrl from '../../assets/fonts/atkinson-hyperlegible/atkinson-hyperlegible-latin-400-normal.woff2?url';
import boldUrl from '../../assets/fonts/atkinson-hyperlegible/atkinson-hyperlegible-latin-700-normal.woff2?url';
import type { PdfFontId } from '@lib/pdf/fit';
import { isLargePrintFont } from '@lib/tools/page-fonts';

/*
 * Atkinson Hyperlegible for large-print previews: two small latin woff2 files (converted
 * from the PDF TTFs, SIL OFL), fetched with the FontFace API the first time large print is
 * switched on, never on page view. Each face joins document.fonts only once it has loaded,
 * so the preview keeps Geist until then and swaps glyphs in place: SVG text sits at fixed
 * positions, so nothing on the page moves.
 */

/** Our own family name, so a locally installed Atkinson (another version) never stands in. */
export const PREVIEW_ATKINSON_FAMILY = 'KPM Atkinson Hyperlegible';

const FACES = [
  { url: regularUrl, weight: '400' },
  { url: boldUrl, weight: '700' },
] as const;

let loading: Promise<void> | null = null;

/** Loads the large-print preview faces once. Failures leave the preview in Geist. */
export function loadPreviewFont(): Promise<void> {
  if (loading) return loading;
  if (typeof FontFace === 'undefined' || typeof document === 'undefined') return Promise.resolve();
  loading = Promise.all(
    FACES.map(async ({ url, weight }) => {
      const face = new FontFace(PREVIEW_ATKINSON_FAMILY, `url(${url}) format('woff2')`, { weight, style: 'normal', display: 'swap' });
      document.fonts.add(await face.load());
    }),
  ).then(
    () => undefined,
    (error: unknown) => console.warn('[preview] Atkinson Hyperlegible didn’t load; the preview stays in Geist.', error),
  );
  return loading;
}

/** The CSS font-family for a PDF font in a preview: Atkinson (once loaded) for large print, else Geist. */
export const previewFontFamily = (font: PdfFontId): string =>
  isLargePrintFont(font) ? `"${PREVIEW_ATKINSON_FAMILY}", var(--font-sans)` : 'var(--font-sans)';
