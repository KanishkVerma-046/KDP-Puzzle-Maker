import { batch, computed } from '@preact/signals';
import { getMarketplace, type InkPaperId, type MarketplaceId } from '@lib/kdp';
import {
  calculateRoyalty,
  defaultPrice,
  parseRoyaltySearch,
  ROYALTY_DEFAULTS,
  royaltyAnnouncement,
  royaltySearch,
  type RoyaltyOutcome,
} from '@lib/tools/royalty';
import { createCalculatorState } from '../shared/calculator-state';

/*
 * State shared by the royalty calculator's two islands (settings and result): one module
 * instance per page. Logic lives in @lib/tools/royalty; timing and URL sync in
 * createCalculatorState.
 */
const calculator = createCalculatorState({
  defaults: ROYALTY_DEFAULTS,
  calculate: calculateRoyalty,
  announce: (outcome) => royaltyAnnouncement(outcome),
  parse: parseRoyaltySearch,
  search: (settings) => royaltySearch(settings),
});
const { settings, update, shown, settled } = calculator;

let lastPriced: { book: string; outcome: RoyaltyOutcome } | undefined;

/** `shown`, but while a price is being typed it keeps the last one KDP would take. */
export const view = computed(() => {
  const current = shown.value;
  if (!current.ok) return current;
  // Everything but the price: an earlier result is only kept for the same book.
  const book = JSON.stringify({ ...settings.peek(), price: '' });
  if (current.result.priceError && !settled.value && lastPriced?.book === book) return lastPriced.outcome;
  if (!current.result.priceError) lastPriced = { book, outcome: current };
  return current;
});

export const state = {
  ...calculator,
  market: computed(() => settings.value.market),
  pages: computed(() => settings.value.pages),
  paper: computed(() => settings.value.paper),
  trim: computed(() => settings.value.trim),
  price: computed(() => settings.value.price),
  expanded: computed(() => settings.value.expanded),
  /** A new currency starts at its own default price: 15 USD isn't 15 yen. */
  setMarket: (market: MarketplaceId) => {
    const { market: from, price } = settings.value;
    const sameCurrency = getMarketplace(from).currency === getMarketplace(market).currency;
    update({ market, price: sameCurrency ? price : defaultPrice(market) });
  },
  setPages: (pages: string) => update({ pages }, { typing: true }),
  setPaper: (paper: InkPaperId) => update({ paper }),
  setTrim: (trim: string) => update({ trim }),
  // Batched: `view` must not see the new price before `settled` turns false.
  setPrice: (price: string) => batch(() => update({ price }, { typing: true })),
  setExpanded: (expanded: boolean) => update({ expanded }),
};
