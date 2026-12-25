import { useEffect } from 'preact/hooks';
import { patchIfLate } from '@components/generator/late-island';
import { Callout } from '@components/ui/Callout';
import { CopyButton } from '@components/ui/CopyButton';
import { Icon } from '@components/ui/Icon';
import { kdpCalculators } from '@config/nav';
import { COVER, formatPages, getInkPaper, getTrim, inkPaperPhrase, withUnit } from '@lib/kdp';
import { otherUnit } from '@lib/tools/book';
import { coverSearch } from '@lib/tools/cover';
import { formatWidth, spinePixels, spineSummary, type SpineResult as Result, type Units } from '@lib/tools/spine';
import { announcement, settings, shown, startUrlSync, units, state } from './state';

const coverCalculator = kdpCalculators[1];
// One term and its value: stacked on phones, side by side from sm.
const row = 'grid gap-0.5 sm:grid-cols-[6.5rem_minmax(0,1fr)] sm:gap-6';

/**
 * Spine calculator result (island, preview slot): the width in the chosen unit, the
 * other unit and pixels, the spine text rule, and Copy result. A polite live region
 * reads a short summary once the input settles.
 */
function SpineResult() {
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

  return (
    <>
      <div class="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div class="min-w-0">
          <p class="text-display-xl whitespace-nowrap text-ink tabular-nums">{formatWidth(width, u)}</p>
          <p class="mt-2 text-body-md text-body tabular-nums">
            Also {formatWidth(width, otherUnit(u))}, or {withUnit(spinePixels(width), 'px')} at {withUnit(COVER.minImageDpi, 'DPI')}
          </p>
        </div>
        <CopyButton
          text={() => spineSummary(result, value, `${window.location.origin}${window.location.pathname}`)}
        />
      </div>

      {result.addedBlankPages > 0 && (
        <Callout tone="info" title={`KDP rounds ${formatPages(result.pages)} up to ${result.printedPages}`}>
          Printed books have an even number of pages, so KDP adds a blank page. The width above is for{' '}
          {formatPages(result.printedPages)}.
        </Callout>
      )}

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
                  Not allowed. KDP prints spine text from {formatPages(spineText.minPages)}; its Cover Creator needs{' '}
                  {spineText.coverCreatorMinPages}.
                </span>
              </>
            )}
          </dd>
        </div>
        <div class={row}>
          <dt class="text-mute">Formula</dt>
          <dd class="text-ink tabular-nums">
            {formatPages(result.printedPages)} × {withUnit(factor, 'in')} per page
          </dd>
        </div>
        <div class={row}>
          <dt class="text-mute">Page limits</dt>
          <dd class="text-ink">
            {result.limits.min} to {formatPages(result.limits.max)} for {getTrim(value.trim).label}, {inkPaperPhrase(value.paper)}
          </dd>
        </div>
      </dl>

      <p class="text-body-md text-body">
        <a href={`${coverCalculator.href}${coverSearch(value)}`} class="text-link underline hover:text-link-deep">
          See this spine on the full cover layout
        </a>
        , drawn to scale with the spine text area and its clearance.
      </p>
    </>
  );
}

export default patchIfLate(SpineResult, state.moved);
