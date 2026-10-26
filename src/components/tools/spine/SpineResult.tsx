import { useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { Button } from '@components/ui/Button';
import { Callout } from '@components/ui/Callout';
import { Icon } from '@components/ui/Icon';
import { COVER, getInkPaper, getTrim, inkPaperPhrase } from '@lib/kdp';
import { formatWidth, spinePixels, spineSummary, type SpineResult as Result, type Units } from '@lib/tools/spine';
import { announcement, settings, shown, startUrlSync, units } from './state';

const otherUnit = (u: Units): Units => (u === 'in' ? 'mm' : 'in');
// One term and its value: stacked on phones, side by side from sm.
const row = 'grid gap-0.5 sm:grid-cols-[6.5rem_minmax(0,1fr)] sm:gap-6';

/**
 * Spine calculator result (island, preview slot): the width in the chosen unit, the
 * other unit and pixels, the spine text rule, and Copy result. A polite live region
 * reads a short summary once the input settles.
 */
export default function SpineResult() {
  useEffect(startUrlSync, []);
  const current = shown.value;
  const u = units.value;

  return (
    <div class="flex flex-col gap-6">
      {current.ok ? <ResultView result={current.result} units={u} /> : (
        <Callout tone="warning" title="No spine width yet">
          {current.message}
        </Callout>
      )}
      <p role="status" class="sr-only">
        {announcement.value}
      </p>
    </div>
  );
}

function ResultView({ result, units: u }: { result: Result; units: Units }) {
  const { width, spineText } = result;
  const value = settings.value;
  const factor = getInkPaper(value.paper).spinePerPage;
  const clearShare = Math.min(50, (spineText.clearance / width) * 100);

  return (
    <>
      <div class="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div class="min-w-0">
          <p class="text-display-xl whitespace-nowrap text-ink tabular-nums">{formatWidth(width, u)}</p>
          <p class="mt-2 text-body-md text-body tabular-nums">
            Also {formatWidth(width, otherUnit(u))}, or {spinePixels(width)} px at {COVER.minImageDpi} DPI
          </p>
        </div>
        <CopyResult result={result} />
      </div>

      {result.addedBlankPages > 0 && (
        <Callout tone="info" title={`KDP rounds ${result.pages} pages up to ${result.printedPages}`}>
          Printed books have an even number of pages, so KDP adds a blank page. The width above is for{' '}
          {result.printedPages} pages.
        </Callout>
      )}

      {/* The spine as it sits on the flat cover, left to right: clearance, text area, clearance. */}
      <div aria-hidden="true" class="flex h-9 overflow-hidden rounded-sm border border-input bg-surface">
        {spineText.usableWidth !== null ? (
          <>
            <span class="h-full bg-border-soft" style={{ width: `${clearShare}%` }} />
            <span class="flex h-full flex-1 items-center justify-center border-x border-dashed border-input px-1 text-body-sm text-mute">
              Spine text
            </span>
            <span class="h-full bg-border-soft" style={{ width: `${clearShare}%` }} />
          </>
        ) : (
          <span class="flex h-full flex-1 items-center justify-center bg-border-soft text-body-sm text-mute">
            No spine text
          </span>
        )}
      </div>

      <dl class="flex flex-col gap-3 text-body-md">
        <div class={row}>
          <dt class="text-mute">Spine text</dt>
          <dd class="flex items-start gap-1.5 text-ink">
            {spineText.usableWidth !== null ? (
              <>
                <Icon name="check" size={16} class="mt-0.5 shrink-0 text-success" />
                <span>
                  Allowed. Keep it within {formatWidth(spineText.usableWidth, u)}, leaving{' '}
                  {formatWidth(spineText.clearance, u)} clear on each side.
                </span>
              </>
            ) : (
              <>
                <Icon name="warning" size={16} class="mt-0.5 shrink-0 text-warning" />
                <span>
                  Not allowed. KDP prints spine text from {spineText.minPages} pages; its Cover Creator needs{' '}
                  {spineText.coverCreatorMinPages}.
                </span>
              </>
            )}
          </dd>
        </div>
        <div class={row}>
          <dt class="text-mute">Formula</dt>
          <dd class="text-ink tabular-nums">
            {result.printedPages} pages × {factor} in per page
          </dd>
        </div>
        <div class={row}>
          <dt class="text-mute">Page limits</dt>
          <dd class="text-ink">
            {result.limits.min} to {result.limits.max} pages for {getTrim(value.trim).label}, {inkPaperPhrase(value.paper)}
          </dd>
        </div>
      </dl>
    </>
  );
}

function CopyResult({ result }: { result: Result }) {
  const state = useSignal<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    clearTimeout(timer.current);
    try {
      const pageUrl = `${window.location.origin}${window.location.pathname}`;
      await navigator.clipboard.writeText(spineSummary(result, settings.value, pageUrl));
      state.value = 'copied';
      timer.current = setTimeout(() => (state.value = 'idle'), 2500);
    } catch {
      state.value = 'failed';
    }
  };

  return (
    <div class="flex flex-col items-start gap-1.5">
      <Button variant="secondary" size="sm" leadingIcon={state.value === 'copied' ? 'check' : 'copy'} onClick={copy}>
        {state.value === 'copied' ? 'Copied' : 'Copy result'}
      </Button>
      <span role="status" class={state.value === 'failed' ? 'max-w-48 text-body-sm text-error' : 'sr-only'}>
        {state.value === 'copied' && 'Result copied'}
        {state.value === 'failed' && "Couldn't copy. Select the result and copy it yourself."}
      </span>
    </div>
  );
}
