import { useEffect } from 'preact/hooks';
import { Callout } from '@components/ui/Callout';
import { CopyButton } from '@components/ui/CopyButton';
import { Icon } from '@components/ui/Icon';
import { COVER, inkPaperPhrase } from '@lib/kdp';
import { formatWidth, otherUnit, type Units } from '@lib/tools/book';
import { coverSummary, formatSize, type CoverResult as Result } from '@lib/tools/cover';
import { CoverDiagram } from './CoverDiagram';
import { state } from './state';

// One term and its value: stacked on phones, side by side from sm.
const row = 'grid gap-0.5 sm:grid-cols-[6.5rem_minmax(0,1fr)] sm:gap-6';

/**
 * Cover calculator result (island, preview slot): the full cover size in the chosen
 * unit, the other unit and pixels, the diagram, each panel, the zones and Copy result.
 * A polite live region reads a short summary once the input settles.
 */
export default function CoverResult() {
  useEffect(state.startUrlSync, []);
  const current = state.shown.value;

  return (
    <div class="flex flex-col gap-6">
      {current.ok ? (
        <ResultView result={current.result} units={state.units.value} />
      ) : (
        <Callout tone="warning" title="No cover size yet">
          {current.message}
        </Callout>
      )}
      <p role="status" class="sr-only">
        {state.announcement.value}
      </p>
    </div>
  );
}

/** "12.5202 × 9.25 in", breaking only after the × on narrow screens. */
function Size({ width, height, units }: { width: number; height: number; units: Units }) {
  const [w, h] = formatSize(width, height, units).split(' × ');
  return (
    <>
      <span class="whitespace-nowrap">{w} ×</span> <span class="whitespace-nowrap">{h}</span>
    </>
  );
}

function ResultView({ result, units: u }: { result: Result; units: Units }) {
  const { layout, trim, pixels } = result;
  const settings = state.settings.value;
  // A value and its unit never split across lines.
  const w = (inches: number) => <span class="whitespace-nowrap">{formatWidth(inches, u)}</span>;

  return (
    <>
      <div class="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div class="min-w-0">
          <p class="text-display-xl text-ink tabular-nums">
            <Size width={layout.width} height={layout.height} units={u} />
          </p>
          <p class="mt-2 text-body-md text-body tabular-nums">
            Full cover with bleed. Also {formatSize(layout.width, layout.height, otherUnit(u))}, or {pixels.width} ×{' '}
            {pixels.height} px at {COVER.minImageDpi} DPI.
          </p>
        </div>
        <CopyButton
          text={() => coverSummary(result, settings, `${window.location.origin}${window.location.pathname}`)}
        />
      </div>

      {result.addedBlankPages > 0 && (
        <Callout tone="info" title={`KDP rounds ${result.pages} pages up to ${result.printedPages}`}>
          Printed books have an even number of pages, so KDP adds a blank page. The sizes here are for{' '}
          {result.printedPages} pages.
        </Callout>
      )}

      <CoverDiagram
        layout={layout}
        units={u}
        id="cover-diagram"
        title={`Cover layout for ${trim.label}, ${result.printedPages} pages, ${inkPaperPhrase(settings.paper)}`}
      />

      <dl class="flex flex-col gap-3 text-body-md">
        <div class={row}>
          <dt class="text-mute">Back cover</dt>
          <dd class="text-ink tabular-nums">
            <Size width={trim.width} height={trim.height} units={u} />
          </dd>
        </div>
        <div class={row}>
          <dt class="text-mute">Spine</dt>
          <dd class="text-ink tabular-nums">
            <Size width={layout.spineWidth} height={trim.height} units={u} />
          </dd>
        </div>
        <div class={row}>
          <dt class="text-mute">Front cover</dt>
          <dd class="text-ink tabular-nums">
            <Size width={trim.width} height={trim.height} units={u} />
          </dd>
        </div>
        <div class={row}>
          <dt class="text-mute">Bleed</dt>
          <dd class="text-ink">{w(layout.bleed)} on the top, bottom and both outside edges</dd>
        </div>
        <div class={row}>
          <dt class="text-mute">Safe zone</dt>
          <dd class="text-ink">
            Keep text {w(COVER.textSafeInset)} inside the trim and fold lines. Fold lines can shift{' '}
            {w(layout.foldVariance)} either way.
          </dd>
        </div>
        <div class={row}>
          <dt class="text-mute">Spine text</dt>
          <dd class="flex items-start gap-1.5 text-ink">
            {result.spineTextWidth !== null ? (
              <>
                <Icon name="check" size={16} class="mt-0.5 shrink-0 text-success" />
                <span>
                  Allowed. Keep it within {w(result.spineTextWidth)}, leaving {w(layout.spineText.clearance)} clear on
                  each side.
                </span>
              </>
            ) : (
              <>
                <Icon name="warning" size={16} class="mt-0.5 shrink-0 text-warning" />
                <span>
                  Not allowed. KDP prints spine text from {layout.spineText.minPages} pages; its Cover Creator needs{' '}
                  {COVER.coverCreatorSpineTextMinPages}.
                </span>
              </>
            )}
          </dd>
        </div>
        <div class={row}>
          <dt class="text-mute">Barcode</dt>
          <dd class="text-ink">
            Unless you add your own, KDP prints its barcode in a{' '}
            <Size width={layout.barcode.width} height={layout.barcode.height} units={u} /> white box in the lower right of
            the back cover. Keep that corner clear; KDP’s template shows the exact spot.
          </dd>
        </div>
        <div class={row}>
          <dt class="text-mute">Pixels</dt>
          <dd class="text-ink">
            Rounded up to whole pixels for Canva and other design apps. Rounding down would leave the canvas a
            fraction smaller than the cover; the extra sliver falls in the bleed.
          </dd>
        </div>
        <div class={row}>
          <dt class="text-mute">Page limits</dt>
          <dd class="text-ink">
            {result.limits.min} to {result.limits.max} pages for {trim.label}, {inkPaperPhrase(settings.paper)}
          </dd>
        </div>
      </dl>
    </>
  );
}
