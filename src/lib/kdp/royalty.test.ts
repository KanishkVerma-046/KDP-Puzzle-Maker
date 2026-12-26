import { describe, expect, it } from 'vitest';
import observed from './__fixtures__/kdp-royalty-calculator.json';
import type { InkPaperId } from './data';
import { EXPANDED_DISTRIBUTION, MARKETPLACES, PRINTING_COSTS, ROYALTY_RATES, ROYALTY_VERIFIED_ON, type MarketplaceId } from './royalty-data';
import {
  expandedDistribution,
  expandedMinListPrice,
  minListPrice,
  parseMoney,
  printingCost,
  royalty,
  royaltyRate,
  roundMoney,
} from './royalty';

const cost = (market: MarketplaceId, paper: InkPaperId, trim: string, pages: number) => {
  const result = printingCost(market, paper, trim, pages);
  if (!result.ok) throw new Error(result.reason);
  return result.cost;
};

/** Royalty at a list price, both as shown (rounded to the currency's unit). */
const earn = (market: MarketplaceId, paper: InkPaperId, pages: number, price: number, expanded = false) =>
  royalty(market, price, cost(market, paper, '6x9', pages), expanded);

describe('data', () => {
  it('is sourced and dated', () => {
    for (const table of [PRINTING_COSTS, ROYALTY_RATES, EXPANDED_DISTRIBUTION]) {
      expect(table.sourceUrl).toMatch(/^https:\/\/kdp\.amazon\.com\//);
      expect(table.verifiedOn).toBe(ROYALTY_VERIFIED_ON);
      expect(table.verified).toBe(true);
    }
    expect(MARKETPLACES).toHaveLength(14);
  });

  it('keeps each marketplace’s threshold and maximum list price', () => {
    expect(Object.fromEntries(MARKETPLACES.map((m) => [m.id, [m.currency, m.highRateFrom, m.maxListPrice]]))).toEqual({
      us: ['USD', 9.99, 250],
      ca: ['CAD', 13.99, 350],
      uk: ['GBP', 7.99, 250],
      de: ['EUR', 9.99, 250],
      fr: ['EUR', 9.99, 250],
      it: ['EUR', 9.99, 250],
      es: ['EUR', 9.99, 250],
      nl: ['EUR', 9.99, 250],
      ie: ['EUR', 9.99, 250],
      be: ['EUR', 9.99, 250],
      pl: ['PLN', 40, 1200],
      se: ['SEK', 110, 2500],
      au: ['AUD', 13.99, 350],
      jp: ['JPY', 1000, 30000],
    });
  });
});

describe('KDP’s worked examples (printing cost and royalty help pages)', () => {
  it('prints 300 black pages on Amazon.com for 4.60 USD', () => {
    expect(cost('us', 'black-white', '6x9', 300)).toBe(4.6);
  });

  it('prints 55 black pages on Amazon.co.uk for the fixed 1.93 GBP', () => {
    expect(cost('uk', 'black-white', '6x9', 55)).toBe(1.93);
  });

  it('prints 150 standard colour pages on Amazon.de for 4.35 EUR', () => {
    expect(cost('de', 'standard-color', '6x9', 150)).toBe(4.35);
  });

  it('prints 600 standard colour pages on Amazon.ca for 23.46 CAD', () => {
    expect(cost('ca', 'standard-color', '6x9', 600)).toBe(23.46);
  });

  it('prints 50 premium colour large-trim pages on Amazon.com.au for 7.42 AUD', () => {
    expect(cost('au', 'premium-color', '8.5x11', 50)).toBe(7.42);
  });

  it('pays 4.00 USD on a 333-page book at 15 USD', () => {
    expect(roundMoney('us', cost('us', 'black-white', '6x9', 333))).toBe(5);
    expect(earn('us', 'black-white', 333, 15)).toBe(4);
  });

  it('pays 1.00 USD for the same book through Expanded Distribution', () => {
    expect(earn('us', 'black-white', 333, 15, true)).toBe(1);
  });
});

describe('KDP’s royalty calculator (read signed out on 26 December 2026)', () => {
  const ids = observed.marketplaces as MarketplaceId[];

  it('covers every ink, both trim classes and both sides of each band', () => {
    expect(observed.cases.length).toBeGreaterThanOrEqual(40);
  });

  it.each(observed.cases.map((c) => ({ c, name: `${c[0]} ${c[1]}, ${c[2]} pages` })))('$name', ({ c }) => {
    const [paper, trim, pages, values] = c as [InkPaperId, string, number, ([number, number] | null)[]];
    ids.forEach((market, index) => {
      const seen = values[index];
      const result = printingCost(market, paper, trim, pages);
      if (!seen) return expect(result.ok, market).toBe(false);
      expect(result.ok && result.cost, market).toBe(seen[0]);
      expect(minListPrice(market, seen[0]), `${market} minimum`).toBe(seen[1]);
    });
  });

  // What the calculator showed as the estimated royalty.
  it.each([
    ['us', 'black-white', 120, 9.98, 2.55],
    ['us', 'black-white', 120, 9.99, 3.55],
    ['uk', 'black-white', 120, 7.98, 1.94],
    ['uk', 'black-white', 120, 7.99, 2.74],
    ['ca', 'black-white', 120, 13.98, 3.81],
    ['au', 'black-white', 120, 13.99, 3.33],
    ['de', 'black-white', 120, 9.98, 2.8],
    ['jp', 'black-white', 120, 999, 54],
    ['jp', 'black-white', 120, 1000, 154],
    ['pl', 'black-white', 120, 39, 9.27],
    ['se', 'black-white', 120, 109, 30.05],
    ['se', 'black-white', 120, 110, 41.55],
    ['us', 'black-groundwood', 151, 9.99, 3.27],
    ['au', 'black-white', 301, 16.24, 0.7],
    ['us', 'black-white', 333, 9.99, 1],
    ['jp', 'black-groundwood', 24, 1001, 190],
    ['au', 'premium-color', 100, 30, 7.08],
  ] as const)('royalty on %s, %s, %i pages at %f', (market, paper, pages, price, expected) => {
    expect(royalty(market, price, cost(market, paper, '5x8', pages))).toBe(expected);
  });
});

describe('page bands and trim classes', () => {
  it('charges per page from 110 pages, and from 108 on Amazon.com.au', () => {
    expect(cost('us', 'black-white', '6x9', 108)).toBe(2.3);
    expect(cost('us', 'black-white', '6x9', 110)).toBe(2.32);
    expect(cost('au', 'black-white', '6x9', 106)).toBe(4.74);
    expect(cost('au', 'black-white', '6x9', 108)).toBe(4.796);
  });

  it('switches premium colour after 40 pages', () => {
    expect(cost('us', 'premium-color', '6x9', 40)).toBe(3.6);
    expect(cost('us', 'premium-color', '6x9', 42)).toBe(3.73);
  });

  it('charges the large rate only above 6.12 in wide or 9 in high', () => {
    expect(cost('us', 'black-white', '6x9', 300)).toBe(4.6);
    expect(cost('us', 'black-white', '6.14x9.21', 300)).toBe(6.1);
    expect(cost('us', 'black-white', '8.25x6', 300)).toBe(6.1);
  });

  it('says why a combination has no cost', () => {
    expect(printingCost('au', 'standard-color', '6x9', 100)).toEqual({ ok: false, reason: 'marketplace' });
    expect(printingCost('us', 'standard-color', '8.27x11.69', 100)).toEqual({ ok: false, reason: 'trim' });
    expect(printingCost('us', 'standard-color', '6x9', 70)).toEqual({ ok: false, reason: 'pages' });
    expect(printingCost('us', 'black-white', '8.5x11', 592)).toEqual({ ok: false, reason: 'pages' });
    expect(printingCost('us', 'black-white', '6x9', 23)).toEqual({ ok: false, reason: 'pages' });
  });
});

describe('minimum list price at the 50% / 60% threshold', () => {
  it('divides by 50% while the result still earns 50%', () => {
    expect(minListPrice('us', 4.6)).toBe(9.2);
    expect(minListPrice('us', 4.99)).toBe(9.98);
  });

  it('jumps to the threshold when neither division lands in its own band', () => {
    // 5.08 / 50% = 10.16 (a 60% price); 5.08 / 60% = 8.47 (a 50% price).
    expect(minListPrice('us', 5.08)).toBe(9.99);
    expect(royaltyRate('us', 9.99)).toBe(0.6);
    expect(royalty('us', 9.99, 5.08)).toBeGreaterThanOrEqual(0);
    // One cent below, the 50% rate no longer covers printing.
    expect(royalty('us', 9.98, 5.08)).toBeLessThan(0);
  });

  it('divides by 60% above the threshold, rounding to the nearest unit as KDP does', () => {
    expect(minListPrice('us', 6.1)).toBe(10.17);
    expect(minListPrice('au', 9.02)).toBe(15.03);
    expect(minListPrice('jp', 886)).toBe(1477);
    // 15.03 × 60% is a fraction of a cent short of 9.02: shown as 0.00, not a loss.
    expect(Object.is(royalty('au', 15.03, 9.02), 0)).toBe(true);
  });

  it('never leaves a loss at the minimum, for every marketplace and page count', () => {
    for (const m of MARKETPLACES) {
      for (let pages = 24; pages <= 828; pages += 2) {
        for (const trim of ['6x9', '8x10']) {
          const c = cost(m.id, 'black-white', trim, pages);
          expect(royalty(m.id, minListPrice(m.id, c), c), `${m.id} ${trim} ${pages}`).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });
});

describe('money', () => {
  it('has no floating-point cent errors', () => {
    expect(royalty('us', 12.99, 2.32)).toBe(5.47);
    expect(royalty('us', 0.99 + 9, 2.2768)).toBe(3.72);
    expect(roundMoney('us', 2.675)).toBe(2.68);
    expect(roundMoney('jp', 419.5)).toBe(420);
  });

  it('reads typed prices strictly, in the currency’s decimals', () => {
    expect(parseMoney('us', '9.99')).toBe(9.99);
    expect(parseMoney('us', ' 9,99 ')).toBe(9.99);
    expect(parseMoney('us', '10')).toBe(10);
    expect(parseMoney('us', '.5')).toBe(0.5);
    for (const bad of ['', 'abc', '9.999', '-1', '1e3', '9.9.9', '1,000.00']) expect(parseMoney('us', bad), bad).toBeNull();
    expect(parseMoney('jp', '1000')).toBe(1000);
    expect(parseMoney('jp', '999.5')).toBeNull();
  });
});

describe('Expanded Distribution', () => {
  it('is offered on Amazon.com and Amazon.co.uk only', () => {
    for (const m of MARKETPLACES) {
      const result = expandedDistribution(m.id, 'black-white', '6x9');
      expect(result.ok, m.id).toBe(m.id === 'us' || m.id === 'uk');
    }
  });

  it('follows KDP’s trim table for each ink and paper', () => {
    const ok = (paper: InkPaperId, trim: string) => expandedDistribution('us', paper, trim).ok;
    expect(ok('black-white', '8.5x11')).toBe(true);
    expect(ok('black-white', '8.5x8.5')).toBe(false);
    expect(ok('black-cream', '6x9')).toBe(true);
    expect(ok('black-cream', '8.5x11')).toBe(false);
    expect(ok('black-groundwood', '5.06x7.81')).toBe(false);
    expect(ok('premium-color', '5x8')).toBe(false);
    expect(ok('standard-color', '8.5x8.5')).toBe(true);
    expect(ok('black-white', '8.27x11.69')).toBe(false);
  });

  it('rounds its lowest price up, so the 40% royalty is never negative', () => {
    expect(expandedMinListPrice('us', 4.6)).toBe(11.5);
    expect(expandedMinListPrice('us', 2.32)).toBe(5.8);
    expect(expandedMinListPrice('us', 3.295)).toBe(8.24);
    expect(royalty('us', 8.24, 3.295, true)).toBeGreaterThanOrEqual(0);
  });
});
