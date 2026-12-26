import { describe, expect, it } from 'vitest';
import {
  calculateRoyalty,
  defaultPrice,
  formatMoney,
  parseRoyaltySearch,
  ROYALTY_DEFAULTS,
  royaltyAnnouncement,
  royaltySearch,
  royaltyTableRows,
  type RoyaltyResult,
  type RoyaltySettings,
} from './royalty';

const at = (patch: Partial<RoyaltySettings>) => calculateRoyalty({ ...ROYALTY_DEFAULTS, ...patch });
const result = (patch: Partial<RoyaltySettings> = {}): RoyaltyResult => {
  const outcome = at(patch);
  if (!outcome.ok) throw new Error(outcome.message);
  return outcome.result;
};

describe('URL', () => {
  it('round-trips the settings', () => {
    const settings: RoyaltySettings = {
      market: 'uk',
      pages: '200',
      paper: 'black-cream',
      trim: '6x9',
      price: '8.99',
      expanded: true,
    };
    expect(royaltySearch(settings)).toBe('?market=uk&pages=200&paper=cream&trim=6x9&price=8.99&expanded=1');
    expect(parseRoyaltySearch(royaltySearch(settings))).toEqual(settings);
  });

  it('falls back quietly, with the marketplace’s own default price', () => {
    expect(parseRoyaltySearch('')).toEqual(ROYALTY_DEFAULTS);
    expect(parseRoyaltySearch('?market=br&pages=abc&paper=gold&trim=1x1&price=lots&expanded=yes')).toEqual(ROYALTY_DEFAULTS);
    expect(parseRoyaltySearch('?market=jp').price).toBe('1000');
    expect(defaultPrice('au')).toBe('13.99');
  });
});

describe('result', () => {
  it('works out the default book', () => {
    const r = result();
    expect([r.cost, r.minPrice, r.maxPrice, r.rate, r.royalty, r.priceError]).toEqual([3.04, 6.08, 250, 0.6, 2.95, undefined]);
    expect(r.large).toBe(true);
  });

  it('costs an odd page count as entered, like KDP, and gives the even book’s cost too', () => {
    const r = result({ pages: '333', trim: '6x9', price: '15' });
    expect([r.cost, r.royalty]).toEqual([4.996, 4]);
    expect(r.evenBook).toEqual({ pages: 334, cost: 5.008 });
    expect(result().evenBook).toBeNull();
    // No note when the extra page costs nothing.
    expect(result({ pages: '55', trim: '6x9' }).evenBook).toBeNull();
  });

  it('keeps the cost and limits when the price is out of range or unreadable', () => {
    const low = result({ price: '5' });
    expect(low.royalty).toBeNull();
    expect(low.minPrice).toBe(6.08);
    expect(low.priceError).toBe('KDP takes no less than 6.08\u00A0USD for this book on Amazon.com.');
    expect(result({ price: '251' }).priceError).toBe('KDP takes no more than 250.00\u00A0USD on Amazon.com.');
    expect(result({ price: '' }).priceError).toBe('Enter your list price in USD.');
    expect(result({ price: '9.999' }).priceError).toBe('Enter a price such as 9.99.');
    expect(result({ market: 'jp', price: '999.5' }).priceError).toBe('Enter a price in whole yen, such as 1000.');
  });

  it('says when the higher rate would pay more', () => {
    expect(result({ price: '9.98' }).atThreshold).toEqual({ price: 9.99, royalty: 2.95 });
    expect(result({ price: '9.99' }).atThreshold).toBeNull();
  });

  it('says why a combination is unavailable', () => {
    expect(at({ market: 'au', paper: 'standard-color', price: '13.99' })).toEqual({
      ok: false,
      field: 'paper',
      message: 'KDP doesn’t print standard colour ink on Amazon.com.au. Choose another ink or marketplace.',
    });
    const a4 = at({ paper: 'standard-color', trim: '8.27x11.69' });
    expect(!a4.ok && a4.field).toBe('paper');
    const few = at({ paper: 'standard-color', pages: '40' });
    expect(!few.ok && few.field).toBe('pages');
    expect(!few.ok && few.message).toContain('at least 72\u00A0pages');
  });

  it('adds Expanded Distribution only where KDP offers it', () => {
    expect(result().expanded).toBeNull();
    expect(result({ expanded: true }).expanded).toEqual({ ok: true, minPrice: 7.6, royalty: 0.96 });
    expect(result({ expanded: true, price: '7' }).expanded).toEqual({ ok: true, minPrice: 7.6, royalty: null });
    expect(result({ expanded: true, market: 'de' }).expanded).toEqual({
      ok: false,
      message: 'Expanded Distribution works from Amazon.com and Amazon.co.uk list prices only.',
    });
    const trim = result({ expanded: true, trim: '8.25x8.25' }).expanded;
    expect(trim && !trim.ok && trim.message).toContain('doesn’t take 8.25');
  });
});

describe('price comparison', () => {
  it('lists allowed prices in order, with both sides of the threshold and yours', () => {
    const rows = result({ price: '11.49' }).comparison;
    const prices = rows.map((row) => row.price);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
    expect(new Set(prices).size).toBe(prices.length);
    for (const price of [6.08, 9.98, 9.99, 11.49]) expect(prices).toContain(price);
    expect(Math.min(...prices)).toBe(6.08);
    expect(rows.filter((row) => row.yours).map((row) => row.price)).toEqual([11.49]);
    expect(rows.find((row) => row.price === 9.98)!.rate).toBe(0.5);
    expect(rows.find((row) => row.price === 9.99)!.rate).toBe(0.6);
  });
});

describe('text', () => {
  it('formats money with the currency code', () => {
    expect(formatMoney('us', 4)).toBe('4.00\u00A0USD');
    expect(formatMoney('jp', 30000)).toBe('30,000\u00A0JPY');
    expect(formatMoney('us', -0.09)).toBe('−0.09\u00A0USD');
  });

  it('announces the royalty, or the problem', () => {
    expect(royaltyAnnouncement(at({}))).toBe('Royalty 2.95 USD per sale. Printing cost 3.04 USD.');
    expect(royaltyAnnouncement(at({ price: '1' }))).toContain('KDP takes no less than');
    expect(royaltyAnnouncement(at({ pages: '' }))).toContain('Enter the number of pages');
  });

  it('builds the no-JavaScript table', () => {
    const rows = royaltyTableRows();
    const row = rows.find((r) => r.pages === 120)!;
    expect([row.cost, row.minPrice]).toEqual([3.04, 6.08]);
    expect(row.royalties.map((r) => r.royalty)).toContain(2.95);
    expect(rows.every((r) => r.royalties.every((c) => c.royalty === null || c.royalty >= 0))).toBe(true);
  });
});
