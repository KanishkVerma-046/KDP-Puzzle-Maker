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
  /** Nothing to download or print yet (invalid settings); the reason is shown with the settings. */
  disabled: boolean;
  error: ToolError | null;
  /** First focus or pointer on the actions: start loading the PDF code. */
  onWarm: () => void;
}

/**
 * The actions slot of a generator: Download PDF (primary pill) and Print (secondary),
 * a note that the PDF is the exact print file, progress while the PDF code is still
 * loading, and any export error.
 */
export function GeneratorActions({ id, onDownload, onPrint, downloading, pdfStatus, disabled, error, onWarm }: GeneratorActionsProps) {
  const loadingCode = downloading && pdfStatus !== 'ready';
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
        <Button variant="secondary" leadingIcon="printer" onClick={onPrint} disabled={disabled}>
          Print
        </Button>
      </div>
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
