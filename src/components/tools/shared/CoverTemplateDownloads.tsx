import { useState } from 'preact/hooks';
import { saveFile } from '@components/generator/save-file';
import { Button } from '@components/ui/Button';
import { Callout } from '@components/ui/Callout';
import { COVER, coverPixels, coverSize, formatDimensions, getTrim, withUnit } from '@lib/kdp';
import type { TemplateBook, TemplateFormat } from '@lib/cover/files';
import { formatSize } from '@lib/tools/cover';

/*
 * Cover template downloads (PDF, PNG on white, transparent PNG, SVG) for one book. Used
 * under the cover calculator's result, and as a disclosure in the book builder's review
 * and the page count planner. The template code (and pdf-lib for the PDF) loads only
 * when a button is pressed (@lib/cover/export).
 */

/** Canva's help page with its custom size limits (pixel sizes stop at 8000 × 3125 px). */
export const CANVA_SIZE_HELP_URL = 'https://www.canva.com/help/design-from-scratch/';

const LABELS: Record<TemplateFormat, string> = {
  pdf: 'PDF',
  'png-white': 'PNG on white',
  'png-transparent': 'Transparent PNG',
  svg: 'SVG',
};

/** What the status line calls each file. */
const NAMES: Record<TemplateFormat, string> = {
  pdf: 'PDF template',
  'png-white': 'PNG template',
  'png-transparent': 'transparent PNG template',
  svg: 'SVG template',
};

/** The page's own font stack, loaded, so canvas labels draw in Geist like the PDF. */
async function pageFontFamily(): Promise<string | undefined> {
  const family = getComputedStyle(document.body).fontFamily;
  if (!family) return undefined;
  try {
    await Promise.all([400, 500, 600].map((weight) => document.fonts.load(`${weight} 40px ${family}`)));
  } catch {
    // The fallback fonts still draw readable labels.
  }
  return family;
}

/** A fixed PDF date for browser checks (as the builder's export), never set by the site. */
const testDate = (): Date | undefined => {
  const value = (globalThis as { __KPM_PDF_DATE__?: string }).__KPM_PDF_DATE__;
  return value ? new Date(value) : undefined;
};

export interface CoverTemplateDownloadsProps {
  book: TemplateBook;
  /** Prefix for element ids, unique on the page. */
  id: string;
  /** 'block': a titled section (cover calculator); 'disclosure': a link-like summary that opens the buttons. */
  variant: 'block' | 'disclosure';
  /** Formats offered, in order. Default: all four on the block, PDF and both PNGs in the disclosure. */
  formats?: readonly TemplateFormat[];
}

export function CoverTemplateDownloads({ book, id, variant, formats }: CoverTemplateDownloadsProps) {
  const [busy, setBusy] = useState<TemplateFormat | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);
  const offered = formats ?? (variant === 'block' ? (['pdf', 'png-white', 'png-transparent', 'svg'] as const) : (['pdf', 'png-white', 'png-transparent'] as const));

  const layout = coverSize({ trim: getTrim(book.trim), pageCount: book.pageCount, paper: book.paper });
  const pixels = formatDimensions(coverPixels(layout.width), coverPixels(layout.height), 'px');
  const inches = formatSize(layout.width, layout.height, 'in');

  async function download(format: TemplateFormat) {
    if (busy) return;
    setBusy(format);
    setError(null);
    setStatus(`Making the ${NAMES[format]}…`);
    try {
      const { makeCoverTemplate } = await import('@lib/cover/export');
      const fontFamily = format.startsWith('png') ? await pageFontFamily() : undefined;
      const date = testDate();
      const file = await makeCoverTemplate(format, book, { ...(fontFamily && { fontFamily }), ...(date && { creationDate: date }) });
      saveFile(file.blob, file.fileName);
      setStatus(`${file.fileName} is downloading.`);
    } catch (cause) {
      console.error('Cover template failed', { format, book, cause });
      setStatus('');
      setError(
        format === 'pdf'
          ? 'The PDF maker or its fonts didn’t load. Check your connection and try again, or download a PNG.'
          : `This browser couldn’t draw the ${NAMES[format]}. Try again, or download the PDF.`,
      );
    } finally {
      setBusy(null);
    }
  }

  const buttons = (
    <div class="flex flex-wrap gap-3">
      {offered.map((format) => (
        <Button
          key={format}
          variant="secondary"
          size="md"
          leadingIcon="download"
          loading={busy === format}
          loadingText={`Making the ${NAMES[format]}…`}
          disabled={busy !== null && busy !== format}
          onClick={() => void download(format)}
        >
          {LABELS[format]}
        </Button>
      ))}
    </div>
  );
  const sizes = (
    <p class="text-body-sm text-body tabular-nums">
      PNGs are {pixels} at {withUnit(COVER.minImageDpi, 'DPI')}
      {offered.includes('svg') ? '; the PDF and SVG are vector' : '; the PDF is vector'}, exactly the full cover size. In Canva,
      create the design in inches ({inches}), upload the PNG and stretch it to fill the page as the top layer (
      <a href={CANVA_SIZE_HELP_URL} class="text-link underline underline-offset-2 rounded-sm focus-visible:focus-ring">
        Canva’s size limits
      </a>
      ).
    </p>
  );
  const feedback = (
    <>
      <p role="status" class="sr-only">
        {status}
      </p>
      {error && (
        <Callout tone="error" live title="The template wasn’t made">
          {error}
        </Callout>
      )}
    </>
  );

  if (variant === 'disclosure') {
    return (
      <details class="group">
        <summary class="cursor-pointer text-link underline underline-offset-2 rounded-sm focus-visible:focus-ring">
          Download cover template (PDF / PNG)
        </summary>
        <div id={`${id}-panel`} class="mt-3 flex flex-col gap-3">
          <p class="text-body-sm text-body">
            A colour guide layer for this book’s paperback cover. Put it on top of your design, then delete it before you export.
          </p>
          {buttons}
          {sizes}
          {feedback}
        </div>
      </details>
    );
  }

  return (
    <section aria-labelledby={`${id}-title`} class="flex flex-col gap-3 border-t border-border pt-6">
      <h3 id={`${id}-title`} class="text-heading-md text-ink">
        Download cover template
      </h3>
      <p class="max-w-reading text-body-md text-body">
        A guide layer for this paperback cover, in colour: bleed, trim and fold lines, safe zones, the spine and the barcode area. Put
        it on top of your design, then hide or delete it before you export.
      </p>
      {buttons}
      {sizes}
      {feedback}
    </section>
  );
}
