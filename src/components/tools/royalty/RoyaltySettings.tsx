import { useEffect } from 'preact/hooks';
import { patchIfLate } from '@components/generator/late-island';
import { Checkbox } from '@components/ui/Checkbox';
import { Field } from '@components/ui/Field';
import { NumberInput } from '@components/ui/NumberInput';
import { Select } from '@components/ui/Select';
import { getMarketplace, getTrim, MARKETPLACES, pageLimitsFor, formatPages, type MarketplaceId } from '@lib/kdp';
import { PageCountField, PaperField, TrimField } from '../shared/BookFields';
import { state } from './state';

const marketOptions = MARKETPLACES.map((m) => ({ value: m.id, label: `${m.name} (${m.currency})` }));

/** Royalty calculator settings (island, settings slot). Shares state with RoyaltyResult. */
function RoyaltySettings() {
  useEffect(state.startUrlSync, []);
  const market = getMarketplace(state.market.value);
  const limits = pageLimitsFor(getTrim(state.trim.value), state.paper.value);
  const current = state.outcome.value;
  const priceError = state.settled.value && current.ok ? current.result.priceError : undefined;

  return (
    <div class="flex flex-col gap-5">
      <Field id="royalty-market" label="Marketplace">
        <Select
          name="market"
          options={marketOptions}
          value={state.market.value}
          onChange={(event) => state.setMarket(event.currentTarget.value as MarketplaceId)}
        />
      </Field>
      <PaperField state={state} prefix="royalty" />
      <TrimField state={state} prefix="royalty" hint="Large trims cost more to print." />
      <PageCountField
        state={state}
        prefix="royalty"
        limits={limits}
        hint={limits ? `KDP allows ${limits.min} to ${formatPages(limits.max)} for this trim and paper.` : undefined}
      />
      <Field id="royalty-price" label="List price" hint="The price you enter in KDP, before any tax." error={priceError}>
        <NumberInput
          name="price"
          value={state.price.value}
          step={market.decimals === 0 ? 1 : 0.01}
          unit={market.currency}
          onInput={(event) => state.setPrice(event.currentTarget.value)}
          onBlur={state.settle}
        />
      </Field>
      <Checkbox
        id="royalty-expanded"
        name="expanded"
        label="Show Expanded Distribution"
        hint="Amazon.com and Amazon.co.uk only, on some trim sizes. Distributors may not accept puzzle books."
        checked={state.expanded.value}
        onChange={(event) => state.setExpanded(event.currentTarget.checked)}
      />
    </div>
  );
}

export default patchIfLate(RoyaltySettings, state.moved);
