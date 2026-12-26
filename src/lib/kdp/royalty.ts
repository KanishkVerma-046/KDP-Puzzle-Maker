/**
 * Paperback printing cost, list price limits and royalty from the tables in ./royalty-data.
 * Money is worked in whole ten-thousandths of a currency unit (KDP's per-page costs have up
 * to four decimals), so no cent is lost to floating point. Page counts are taken as given:
 * round an odd count up to even before calling, as KDP prints it.
 */

import type { InkPaperId } from './data';
import {
  EXPANDED_DISTRIBUTION,
  MARKETPLACES,
  PRINTING_COSTS,
  ROYALTY_RATES,
  type Marketplace,
  type MarketplaceId,
} from './royalty-data';
import { getTrim, pageLimitsFor } from './trims';

const SCALE = 10_000;
const units = (amount: number) => Math.round(amount * SCALE);
const percent = (rate: number) => Math.round(rate * 100);

export function getMarketplace(id: MarketplaceId): Marketplace {
  const market = MARKETPLACES.find((m) => m.id === id);
  if (!market) throw new Error(`Unknown marketplace: ${id}`);
  return market;
}

/** One of the currency's smallest price steps, in ten-thousandths. */
const stepOf = (market: Marketplace) => SCALE / 10 ** market.decimals;

/** Half-up to the step (−0 becomes 0). */
const toStep = (value: number, step: number) => Math.floor((value + step / 2) / step) * step + 0;

/** An amount rounded to the marketplace's currency unit, as KDP shows it. */
export const roundMoney = (id: MarketplaceId, amount: number): number =>
  toStep(units(amount), stepOf(getMarketplace(id))) / SCALE;

const PRICE = /^(\d*)(?:[.,](\d+))?$/;

/** A typed list price (point or comma decimal), or null when it isn't one in this currency. */
export function parseMoney(id: MarketplaceId, raw: string): number | null {
  const match = PRICE.exec(raw.trim());
  if (!match || (match[1] === '' && !match[2])) return null;
  const [, whole, fraction = ''] = match;
  if (fraction.length > getMarketplace(id).decimals) return null;
  return Number(`${whole || '0'}.${fraction || '0'}`);
}

export type PrintingCost =
  | { ok: true; cost: number; large: boolean; fixed: number; perPage: number }
  /** 'marketplace': the ink isn't printed there; 'trim': not on this trim; 'pages': outside the limits. */
  | { ok: false; reason: 'marketplace' | 'trim' | 'pages' };

export function printingCost(id: MarketplaceId, paper: InkPaperId, trimId: string, pages: number): PrintingCost {
  const { group } = getMarketplace(id);
  const table = PRINTING_COSTS.tables[paper];
  const rates = table.perPage[group];
  if (!rates) return { ok: false, reason: 'marketplace' };
  const trim = getTrim(trimId);
  const limits = pageLimitsFor(trim, paper);
  if (!limits) return { ok: false, reason: 'trim' };
  if (!Number.isInteger(pages) || pages < limits.min || pages > limits.max) return { ok: false, reason: 'pages' };

  const from = group === 'au' ? (table.perPageFromAu ?? table.perPageFrom) : table.perPageFrom;
  const offset = trim.large ? 1 : 0;
  const flat = table.flat && pages < from;
  const fixed = flat ? table.flat![group][offset] : rates[offset * 2]!;
  const perPage = flat ? 0 : rates[offset * 2 + 1]!;
  return { ok: true, cost: (units(fixed) + pages * units(perPage)) / SCALE, large: trim.large, fixed, perPage };
}

/** The royalty rate a list price earns on an Amazon marketplace. */
export const royaltyRate = (id: MarketplaceId, price: number): number =>
  price >= getMarketplace(id).highRateFrom ? ROYALTY_RATES.high : ROYALTY_RATES.low;

/**
 * The lowest list price KDP takes: printing cost ÷ royalty rate, to the nearest unit. When
 * the cost ÷ the lower rate reaches the higher rate's prices, it divides by the higher
 * rate, but never goes below the threshold (where that result would earn only the lower
 * rate, which doesn't cover printing).
 */
export function minListPrice(id: MarketplaceId, cost: number): number {
  const market = getMarketplace(id);
  const step = stepOf(market);
  const divide = (rate: number) => toStep((units(cost) * 100) / percent(rate), step) / SCALE;
  const low = divide(ROYALTY_RATES.low);
  return low < market.highRateFrom ? low : Math.max(market.highRateFrom, divide(ROYALTY_RATES.high));
}

/** Royalty per sale: list price × rate − printing cost, to the currency unit. Negative below the minimum. */
export function royalty(id: MarketplaceId, price: number, cost: number, expanded = false): number {
  const rate = expanded ? ROYALTY_RATES.expanded : royaltyRate(id, price);
  const earned = (units(price) * percent(rate)) / 100 - units(cost);
  return toStep(earned, stepOf(getMarketplace(id))) / SCALE;
}

export type ExpandedDistribution = { ok: true } | { ok: false; reason: 'marketplace' | 'trim' };

export function expandedDistribution(id: MarketplaceId, paper: InkPaperId, trimId: string): ExpandedDistribution {
  if (!EXPANDED_DISTRIBUTION.marketplaces.includes(id)) return { ok: false, reason: 'marketplace' };
  return EXPANDED_DISTRIBUTION.trims[paper].includes(trimId) ? { ok: true } : { ok: false, reason: 'trim' };
}

/**
 * The lowest list price at which the Expanded Distribution royalty isn't negative: cost ÷
 * its rate, rounded up. Our arithmetic: KDP's pages give no formula and its calculator
 * leaves Expanded Distribution out.
 */
export function expandedMinListPrice(id: MarketplaceId, cost: number): number {
  const step = stepOf(getMarketplace(id));
  return (Math.ceil((units(cost) * 100) / percent(ROYALTY_RATES.expanded) / step) * step) / SCALE;
}
