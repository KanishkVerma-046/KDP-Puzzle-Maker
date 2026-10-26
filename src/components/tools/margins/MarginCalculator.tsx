import { useEffect } from 'preact/hooks';
import { Callout } from '@components/ui/Callout';
import { CopyButton } from '@components/ui/CopyButton';
import { Icon } from '@components/ui/Icon';
import { SegmentedControl } from '@components/ui/SegmentedControl';
import { Switch } from '@components/ui/Switch';
import { getTrim, INTERIOR, MARGIN_ALLOWANCES, pageRangeFor, type MarginProfile, type Margins } from '@lib/kdp';
import { formatWidth, otherUnit, type Units } from '@lib/tools/book';
import { formatSize } from '@lib/tools/cover';
import {
  bandText,
  chosenMargins,
  marginSummary,
  nextStepText,
  pagesHint,
  PROFILE_LABELS,
  PROFILES,
  type MarginResult,
} from '@lib/tools/margins';
import { PageCountField, TrimField, UnitsField } from '../shared/BookFields';
import { SpreadDiagram } from './SpreadDiagram';
import { state } from './state';

const PREFIX = 'margin';

const profileOptions = PROFILES.map((profile) => ({ value: profile, label: PROFILE_LABELS[profile] }));

// One term and its value: stacked on phones, side by side from sm.
const row = 'grid gap-0.5 sm:grid-cols-[8.5rem_minmax(0,1fr)] sm:gap-6';

/**
 * Margin and gutter calculator (one island, embedded in the trim sizes guide): settings,
 * then the result directly below them, both inside the guide's EmbeddedTool card, so no
 * ad can sit between them. The result compares both margin profiles, gives the live area
 * of each page side, the gutter band and the spread diagram. A polite live region reads
 * a short summary once the input settles.
 */
export default function MarginCalculator() {
  useEffect(state.startUrlSync, []);
  const current = state.shown.value;
  const trim = getTrim(state.trim.value);

  return (
    <div class="flex flex-col gap-8">
      <div class="grid items-start gap-5 sm:grid-cols-2">
        <TrimField state={state} prefix={PREFIX} />
        <UnitsField state={state} prefix={PREFIX} />
        <PageCountField state={state} prefix={PREFIX} limits={pageRangeFor(trim)} hint={pagesHint(trim)} />
        <SegmentedControl<MarginProfile>
          name={`${PREFIX}-profile`}
          legend="Margins"
          options={profileOptions}
          value={state.profile.value}
          onChange={state.setProfile}
          hint={`Recommended adds ${formatWidth(MARGIN_ALLOWANCES.edge, state.units.value)} on the edges and ${formatWidth(MARGIN_ALLOWANCES.gutter, state.units.value)} on the gutter.`}
          fullWidth
        />
        <Switch
          id={`${PREFIX}-bleed`}
          class="sm:col-span-2"
          label="Bleed"
          hint={`Only for artwork that runs off the page edge. Adds ${formatWidth(INTERIOR.bleed, state.units.value)} to the outside, top and bottom.`}
          checked={state.bleed.value}
          onChange={(event) => state.setBleed(event.currentTarget.checked)}
        />
      </div>

      <div class="flex flex-col gap-6 border-t border-border pt-6">
        {current.ok ? (
          <ResultView result={current.result} units={state.units.value} />
        ) : (
          <Callout tone="warning" title="No margins yet">
            {current.message}
          </Callout>
        )}
        <p role="status" class="sr-only">
          {state.announcement.value}
        </p>
      </div>
    </div>
  );
}

const SIDES: { key: keyof Margins; label: string }[] = [
  { key: 'inside', label: 'Gutter' },
  { key: 'outside', label: 'Outside' },
  { key: 'top', label: 'Top' },
  { key: 'bottom', label: 'Bottom' },
];

function ResultView({ result, units: u }: { result: MarginResult; units: Units }) {
  const settings = state.settings.value;
  const chosen = chosenMargins(result);
  const { right, left } = result.live;
  // A value and its unit never split across lines.
  const w = (inches: number) => <span class="whitespace-nowrap">{formatWidth(inches, u)}</span>;
  const size = formatSize(right.width, right.height, u);

  return (
    <>
      <div class="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <h4 class="text-heading-md text-ink">
          Margins for {result.trim.label}, {result.printedPages} pages
        </h4>
        <CopyButton
          text={() =>
            marginSummary(
              result,
              settings,
              `${window.location.origin}${window.location.pathname}`,
              window.location.search,
            )
          }
        />
      </div>

      {result.addedBlankPages > 0 && (
        <Callout tone="info" title={`KDP rounds ${result.pages} pages up to ${result.printedPages}`}>
          Printed books have an even number of pages, so KDP adds a blank page. The gutter here is for{' '}
          {result.printedPages} pages.
        </Callout>
      )}

      <div class="table-scroll" role="region" aria-label="Margins by profile" tabindex={0}>
        <table>
          <caption class="sr-only">
            Margins for {result.trim.label}, {result.printedPages} pages, {result.bleed ? 'with' : 'without'} bleed,
            measured from the edge of the PDF page. {PROFILE_LABELS[result.profile]} is selected.
          </caption>
          <thead>
            <tr>
              <th scope="col">Margin</th>
              {PROFILES.map((profile) => (
                <th scope="col" class={profile === result.profile ? 'bg-border-soft' : undefined}>
                  {PROFILE_LABELS[profile]}
                  {profile === result.profile && (
                    <span class="flex items-center gap-1 font-normal text-body">
                      <Icon name="check" size={14} class="shrink-0" />
                      Selected
                    </span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {SIDES.map(({ key, label }) => (
              <tr>
                <th scope="row">{label}</th>
                {PROFILES.map((profile) => (
                  <td class={profile === result.profile ? 'bg-border-soft font-medium text-ink' : undefined}>
                    {formatWidth(result.margins[profile][key], u)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <dl class="flex flex-col gap-3 text-body-md">
        <div class={row}>
          <dt class="text-mute">Live area</dt>
          <dd class="text-ink tabular-nums">
            <span class="whitespace-nowrap">{size}</span> on every page, also{' '}
            <span class="whitespace-nowrap">{formatSize(right.width, right.height, otherUnit(u))}</span>
          </dd>
        </div>
        <div class={row}>
          <dt class="text-mute">Right-hand pages</dt>
          <dd class="text-ink">
            Odd pages (1, 3, 5…). The gutter is on the left: the live area starts {w(right.x)} from the left edge.
          </dd>
        </div>
        <div class={row}>
          <dt class="text-mute">Left-hand pages</dt>
          <dd class="text-ink">
            Even pages (2, 4, 6…). The gutter is on the right: the live area starts {w(left.x)} from the left edge.
          </dd>
        </div>
        <div class={row}>
          <dt class="text-mute">Gutter band</dt>
          <dd class="text-ink">
            {bandText(result.band)}: KDP’s minimum gutter is {w(result.band.gutter)}
            {result.profile === 'recommended' && <>, {w(chosen.inside)} recommended</>}. {nextStepText(result, u)}
          </dd>
        </div>
        <div class={row}>
          <dt class="text-mute">PDF page size</dt>
          <dd class="text-ink">
            <span class="whitespace-nowrap">{formatSize(result.pageSize.width, result.pageSize.height, u)}</span>
            {result.bleed
              ? `: the trim plus ${formatWidth(INTERIOR.bleed, u)} of bleed on the outside, top and bottom.`
              : ', the same as the trim size (no bleed).'}
          </dd>
        </div>
      </dl>

      <SpreadDiagram
        result={result}
        units={u}
        id="margin-diagram"
        title={`${PROFILE_LABELS[result.profile]} margins on facing pages of ${result.trim.label}, ${result.printedPages} pages${result.bleed ? ', with bleed' : ''}`}
      />
    </>
  );
}
