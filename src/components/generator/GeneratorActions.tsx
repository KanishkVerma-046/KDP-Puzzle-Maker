import { useLayoutEffect } from 'preact/hooks';
import type { PdfStatus } from '@lib/workers';
import { Button } from '@components/ui/Button';
import { Callout } from '@components/ui/Callout';
import { ProgressBar } from '@components/ui/ProgressBar';
import type { ToolError } from './errors';
import { actionsId, downloadButtonId } from './SkipToDownload';

export interface GeneratorActionsProps {
  /** Base for ids. */
  id: string;
  onDownload: () => void;
  onPrint: () => void;
  /** A download is under way. */
  downloading: boolean;
  /** Whether the PDF code has loaded (prefetched on the first interaction). */
  pdfStatus: PdfStatus;
  /** Print was pressed while the puzzles were still being made. */
  printing: boolean;
  /** Why there is nothing to download or print, or null (see output.ts). */
  blocked: string | null;
  error: ToolError | null;
  /** First focus or pointer on the actions: start loading the PDF code. */
  onWarm: () => void;
}

const printButtonId = (id: string) => `${id}-print`;

/**
 * The actions slot of a generator: Download PDF (primary pill) and Print (secondary),
 * a note that the PDF is the exact print file, progress while the PDF code is still
 * loading, and any export error.
 */
export function GeneratorActions({ id, onDownload, onPrint, downloading, pdfStatus, printing, blocked, error, onWarm }: GeneratorActionsProps) {
  const disabled = blocked !== null;
  const loadingCode = downloading && pdfStatus !== 'ready';
  // Read before the DOM changes: a button that turns disabled drops keyboard focus to the page.
  const focused = typeof document !== 'undefined' ? document.activeElement : null;
  const hadFocus = focused !== null && (focused.id === downloadButtonId(id) || focused.id === printButtonId(id));
  useLayoutEffect(() => {
    if (disabled && hadFocus) document.getElementById(actionsId(id))?.focus();
  }, [disabled]);
  return (
    <div id={actionsId(id)} tabIndex={-1} class="flex w-full flex-col gap-3 rounded-sm focus-visible:focus-ring" onFocusIn={onWarm} onPointerEnter={onWarm}>
      <div class="flex flex-wrap items-center gap-3">
        <Button
          id={downloadButtonId(id)}
          leadingIcon="download"
          onClick={onDownload}
          disabled={disabled}
          loading={downloading}
          loadingText={loadingCode ? 'Loading the PDF maker…' : 'Making your PDF…'}
        >
          Download PDF
        </Button>
        <Button
          id={printButtonId(id)}
          variant="secondary"
          leadingIcon="printer"
          onClick={onPrint}
          disabled={disabled}
          loading={printing}
          loadingText="Getting the pages ready…"
        >
          Print
        </Button>
      </div>
      {/* In the page from the start, so a reason that appears is announced. */}
      <p role="status" class={blocked ? 'text-body-sm text-ink' : 'sr-only'}>
        {blocked}
      </p>
      <p class="text-body-sm text-mute">Print uses your browser’s page setup. Download PDF gives the exact print file.</p>
      {loadingCode && <ProgressBar id={`${id}-pdf-progress`} label="Loading the PDF maker" pendingText="First download only" />}
      {error && (
        <Callout tone="error" title={error.title} live>
          {error.message}
        </Callout>
      )}
    </div>
  );
}

export default GeneratorActions;
