import { useEffect } from 'preact/hooks';
import { patchIfLate } from '@components/generator/late-island';
import { Callout } from '@components/ui/Callout';
import { CopyButton } from '@components/ui/CopyButton';
import { Icon } from '@components/ui/Icon';
import { formatPages, getMarketplace, ROYALTY_RATES, roundMoney, withUnit } from '@lib/kdp';
import {
  formatMoney,
  formatRate,
  royaltySummary,
  type RoyaltyResult as Result,
} from '@lib/tools/royalty';
import { state, view } from './state';

// One term and its value: stacked on phones, side by side from sm.
const row = 'grid gap-0.5 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-6';
const cell = 'border-b border-border px-2 py-2 text-right first:pl-0 last:pr-0';
const head = 'border-b border-border px-2 py-2 text-right text-label-sm text-ink first:pl-0 first:text-left last:pr-0';

/**
 * Royalty calculator result (island, preview slot): the royalty per sale, what it comes
 * from, KDP's price limits and a comparison of list prices. A polite live region reads a
 * short summary once the input settles.
 */
function RoyaltyResult() {
  useEffect(state.startUrlSync, []);
  const current = view.value;

  return (
    <div class="flex flex-col gap-6">
      {current.ok ? (
        <ResultView result={current.result} />
      ) : (
        <Callout tone="warning" title="No royalty yet">
          {current.message}
        </Callout>
      )}
      <p role="status" class="sr-only">
        {state.announcement.value}
      </p>
    </div>
  );
}

function ResultView({ result }: { result: Result }) {
  const { market, expanded } = result;
  const money = (amount: number) => formatMoney(market, amount);
  const { name } = getMarketplace(market);
  const settings = state.settings.value;
  // The formula's parts keep every decimal KDP gives them.
  const exact = (amount: number) => withUnit(amount, getMarketplace(market).currency);

  return (
    <>
      {result.royalty === null ? (
        <Callout tone="warning" title="No royalty at this price">
          {result.priceError}
        </Callout>
      ) : (
        <div class="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
          <div class="min-w-0">
            <p class="text-body-md text-mute">Estimated royalty per sale</p>
            <p class="mt-1 text-display-xl whitespace-nowrap text-ink tabular-nums">{money(result.royalty)}</p>
            <p class="mt-2 text-body-md text-body tabular-nums">
              {formatRate(result.rate!)} of {money(result.price!)}, minus {money(result.cost)} printing, on {name}
            </p>
          </div>
          <CopyButton
            text={() => royaltySummary(result, settings, `${window.location.origin}${window.location.pathname}`)}
          />
        </div>
      )}

      {result.atThreshold && (
        <Callout tone="info" title={`${money(result.atThreshold.price)} pays more`}>
          From that price the royalty rate is {formatRate(ROYALTY_RATES.high)}, so each sale would earn{' '}
          {money(result.atThreshold.royalty)}.
        </Callout>
      )}

      {result.evenBook && (
        <Callout tone="info" title={`The printed book has ${formatPages(result.evenBook.pages)}`}>
          KDP adds a blank page to an odd count. Like KDP’s calculator, the figures here use the number you entered;
          at {formatPages(result.evenBook.pages)} the printing cost would be {money(result.evenBook.cost)}.
        </Callout>
      )}

      <dl class="flex flex-col gap-3 text-body-md tabular-nums">
        <div class={row}>
          <dt class="text-mute">Printing cost</dt>
          <dd class="text-ink">
            {money(result.cost)}
            <span class="block text-body">
              {result.perPage > 0
                ? `${money(result.fixed)} + ${formatPages(result.pages)} × ${exact(result.perPage)}`
                : 'Fixed cost for a short book'}
              {result.large ? ', large trim' : ', regular trim'}
            </span>
          </dd>
        </div>
        <div class={row}>
          <dt class="text-mute">Royalty rate</dt>
          <dd class="text-ink">{result.rate === null ? '–' : formatRate(result.rate)}</dd>
        </div>
        <div class={row}>
          <dt class="text-mute">Minimum list price</dt>
          <dd class="text-ink">{money(result.minPrice)}</dd>
        </div>
        <div class={row}>
          <dt class="text-mute">Maximum list price</dt>
          <dd class="text-ink">{money(result.maxPrice)}</dd>
        </div>
        {expanded && (
          <div class={row}>
            <dt class="text-mute">Expanded Distribution</dt>
            <dd class="text-ink">
              <span class="mb-1 block text-body">Its distributors may not accept puzzle books: see the note below.</span>
              {!expanded.ok ? (
                <span class="flex items-start gap-1.5">
                  <Icon name="warning" size={16} class="mt-0.5 shrink-0 text-warning" />
                  <span>{expanded.message}</span>
                </span>
              ) : expanded.royalty === null ? (
                <span>
                  Needs a list price of about {money(expanded.minPrice)} or more, so that {formatRate(ROYALTY_RATES.expanded)} of
                  it covers printing. That minimum is our estimate.
                </span>
              ) : (
                <span>
                  {money(expanded.royalty)} per sale ({formatRate(ROYALTY_RATES.expanded)} rate). Lowest price that covers printing, by
                  our estimate: {money(expanded.minPrice)}.
                </span>
              )}
            </dd>
          </div>
        )}
      </dl>

      <Comparison result={result} />
    </>
  );
}

function Comparison({ result }: { result: Result }) {
  const { market, comparison } = result;
  const { currency, decimals } = getMarketplace(market);
  const amount = (value: number) => roundMoney(market, value).toFixed(decimals).replace('-', '−');
  const showExpanded = result.expanded?.ok === true;

  return (
    <div class="relative overflow-x-auto focus-visible:focus-ring" role="region" aria-label="Royalty at other list prices" tabIndex={0}>
      <table class="w-full border-collapse text-body-md tabular-nums">
        <caption class="pb-2 text-left text-label-sm text-ink">Royalty at other list prices, in {currency}</caption>
        <thead>
          <tr>
            <th scope="col" class={head}>List price</th>
            <th scope="col" class={head}>Rate</th>
            <th scope="col" class={head}>Royalty</th>
            {showExpanded && <th scope="col" class={head}>Expanded</th>}
          </tr>
        </thead>
        <tbody>
          {comparison.map((item) => (
            <tr key={item.price} class={item.yours ? 'bg-border-soft font-medium' : undefined}>
              <th scope="row" class="border-b border-border py-2 pr-2 text-left font-normal text-ink">
                {amount(item.price)}
                {item.yours && <span class="ml-2 text-body-sm text-body">Yours</span>}
              </th>
              <td class={cell}>{formatRate(item.rate)}</td>
              <td class={`${cell} text-ink`}>{amount(item.royalty)}</td>
              {showExpanded && (
                <td class={cell}>
                  {item.expanded === null ? (
                    <>
                      –<span class="sr-only">price too low</span>
                    </>
                  ) : (
                    amount(item.expanded)
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default patchIfLate(RoyaltyResult, state.moved);
