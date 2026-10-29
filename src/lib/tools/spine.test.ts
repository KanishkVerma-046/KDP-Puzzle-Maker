import { describe, expect, it } from 'vitest';
import { COVER, getTrim, pageLimitsFor, PAPERBACK_TRIMS, spineWidth } from '@lib/kdp';
import {
  calculateSpine,
  formatWidth,
  parseSpineSearch,
  SPINE_DEFAULTS,
  spineAnnouncement,
  spinePixels,
  spineSearch,
  spineSummary,
  spineTableRows,
  type SpineSettings,
} from './spine';

const settings = (overrides: Partial<SpineSettings> = {}): SpineSettings => ({ ...SPINE_DEFAULTS, ...overrides });

describe('parseSpineSearch', () => {
  it('reads pages, paper, trim and units', () => {
    expect(parseSpineSearch('?pages=300&paper=cream&trim=8.5x11&units=mm')).toEqual({
      pages: '300',
      paper: 'black-cream',
      trim: '8.5x11',
      units: 'mm',
    });
  });

  it('returns the defaults for an empty query', () => {
    expect(parseSpineSearch('')).toEqual(SPINE_DEFAULTS);
  });

  it('accepts every paper name it writes', () => {
    for (const paper of ['black-white', 'black-cream', 'black-groundwood', 'standard-color', 'premium-color'] as const) {
      expect(parseSpineSearch(spineSearch(settings({ paper }))).paper).toBe(paper);
    }
  });

  it('falls back to the default for each unknown or invalid value, keeping the valid ones', () => {
    expect(parseSpineSearch('?pages=abc&paper=glossy&trim=7x7&units=cm')).toEqual(SPINE_DEFAULTS);
    expect(parseSpineSearch('?pages=-4&trim=5x8')).toEqual(settings({ trim: '5x8' }));
    expect(parseSpineSearch('?pages=12.5')).toEqual(SPINE_DEFAULTS);
    expect(parseSpineSearch('?pages=99999')).toEqual(SPINE_DEFAULTS);
  });

  it('keeps a whole page count outside KDP limits, so the error can be shown', () => {
    expect(parseSpineSearch('?pages=10').pages).toBe('10');
  });

  it('ignores parameters it does not know', () => {
    expect(parseSpineSearch('?pages=200&utm_source=x')).toEqual(settings({ pages: '200' }));
  });
});

describe('spineSearch', () => {
  it('writes pages, paper and trim in a fixed order', () => {
    expect(spineSearch(settings({ pages: '120', paper: 'black-white', trim: '6x9' }))).toBe(
      '?pages=120&paper=white&trim=6x9',
    );
  });

  it('adds units only when they are not inches', () => {
    expect(spineSearch(settings({ units: 'mm' }))).toBe('?pages=120&paper=white&trim=6x9&units=mm');
  });

  it('leaves out a page count that is not a whole number', () => {
    expect(spineSearch(settings({ pages: '' }))).toBe('?paper=white&trim=6x9');
    expect(spineSearch(settings({ pages: '1.5' }))).toBe('?paper=white&trim=6x9');
  });

  it('round-trips through parseSpineSearch', () => {
    const value = settings({ pages: '77', paper: 'premium-color', trim: '8.27x11.69', units: 'mm' });
    expect(parseSpineSearch(spineSearch(value))).toEqual(value);
  });
});

describe('calculateSpine', () => {
  it('multiplies the page count by the paper factor', () => {
    const outcome = calculateSpine(settings({ pages: '120' }));
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.result.width).toBe(spineWidth(120, 'black-white'));
    expect(outcome.result.printedPages).toBe(120);
    expect(outcome.result.addedBlankPages).toBe(0);
  });

  it('rounds an odd page count up to even, as KDP does', () => {
    const outcome = calculateSpine(settings({ pages: '121', paper: 'black-cream' }));
    if (!outcome.ok) throw new Error('expected a result');
    expect(outcome.result.pages).toBe(121);
    expect(outcome.result.printedPages).toBe(122);
    expect(outcome.result.addedBlankPages).toBe(1);
    expect(outcome.result.width).toBe(spineWidth(122, 'black-cream'));
  });

  it('trims spaces around the page count', () => {
    expect(calculateSpine(settings({ pages: ' 200 ' })).ok).toBe(true);
  });

  it('allows spine text from the KDP minimum and gives the width inside the clearance', () => {
    const pages = COVER.spineTextMinPages + 1;
    const outcome = calculateSpine(settings({ pages: String(pages) }));
    if (!outcome.ok) throw new Error('expected a result');
    expect(outcome.result.spineText.allowed).toBe(true);
    expect(outcome.result.spineText.usableWidth).toBeCloseTo(
      spineWidth(pages, 'black-white') - 2 * COVER.spineTextClearance,
      12,
    );
  });

  it('has no usable spine-text width below the minimum', () => {
    const outcome = calculateSpine(settings({ pages: String(COVER.spineTextMinPages - 1) }));
    if (!outcome.ok) throw new Error('expected a result');
    expect(outcome.result.spineText.allowed).toBe(false);
    expect(outcome.result.spineText.usableWidth).toBeNull();
    expect(outcome.result.spineText.minPages).toBe(COVER.spineTextMinPages);
    expect(outcome.result.spineText.coverCreatorMinPages).toBe(COVER.coverCreatorSpineTextMinPages);
  });

  it('asks for a page count when the field is empty', () => {
    expect(calculateSpine(settings({ pages: '  ' }))).toEqual({
      ok: false,
      field: 'pages',
      message: 'Enter the number of pages in your book.',
    });
  });

  it('asks for a whole number for decimals, signs and text', () => {
    for (const pages of ['12.5', '-40', 'abc', '1e3']) {
      expect(calculateSpine(settings({ pages }))).toEqual({
        ok: false,
        field: 'pages',
        message: 'Enter a whole number of pages, such as 120.',
      });
    }
  });

  it('states the limits for that trim and paper when the count is too low', () => {
    const limits = pageLimitsFor(getTrim('6x9'), 'black-white')!;
    expect(calculateSpine(settings({ pages: String(limits.min - 2) }))).toEqual({
      ok: false,
      field: 'pages',
      message: `KDP needs at least ${limits.min}\u00A0pages for 6\u00A0× 9\u00A0in on black ink, white paper. It allows ${limits.min} to ${limits.max}.`,
    });
  });

  it('states the limits for that trim and paper when the count is too high', () => {
    const trim = getTrim('8.5x11');
    const limits = pageLimitsFor(trim, 'black-cream')!;
    expect(calculateSpine(settings({ pages: String(limits.max + 2), paper: 'black-cream', trim: trim.id }))).toEqual({
      ok: false,
      field: 'pages',
      message: `KDP allows at most ${limits.max}\u00A0pages for 8.5\u00A0× 11\u00A0in on black ink, cream paper. It allows ${limits.min} to ${limits.max}.`,
    });
  });

  it('accepts an odd count one below the maximum, which rounds up to the maximum', () => {
    const limits = pageLimitsFor(getTrim('6x9'), 'black-white')!;
    const outcome = calculateSpine(settings({ pages: String(limits.max - 1) }));
    if (!outcome.ok) throw new Error('expected a result');
    expect(outcome.result.printedPages).toBe(limits.max);
  });

  it('points at the paper when KDP does not offer it for the trim', () => {
    const trim = PAPERBACK_TRIMS.trims.find((t) => t.pageLimits['standard-color'] === null)!;
    expect(calculateSpine(settings({ paper: 'standard-color', trim: trim.id }))).toEqual({
      ok: false,
      field: 'paper',
      message: `${trim.label} isn’t available with standard colour ink, white paper. Choose another paper or trim size.`,
    });
  });
});

describe('formatWidth and spinePixels', () => {
  it('shows inches to 4 decimals and millimetres to 2', () => {
    expect(formatWidth(0.27024, 'in')).toBe('0.2702\u00A0in');
    expect(formatWidth(0.27024, 'mm')).toBe('6.86\u00A0mm');
  });

  it('gives pixels at the KDP cover resolution, rounded to whole pixels', () => {
    expect(COVER.minImageDpi).toBe(300);
    expect(spinePixels(0.27024)).toBe(81);
  });
});

describe('spineSummary', () => {
  it('is a short plain-text summary with a link back to the settings', () => {
    const value = settings({ pages: '121', paper: 'black-cream' });
    const outcome = calculateSpine(value);
    if (!outcome.ok) throw new Error('expected a result');
    const text = spineSummary(outcome.result, value, 'https://example.com/kdp-spine-calculator');
    const width = spineWidth(122, 'black-cream');
    expect(text).toBe(
      [
        `Spine width: ${formatWidth(width, 'in')} (${formatWidth(width, 'mm')}, ${spinePixels(width)}\u00A0px at ${COVER.minImageDpi}\u00A0DPI)`,
        'Book: 121\u00A0pages (printed as 122), 6\u00A0× 9\u00A0in, black ink, cream paper',
        `Spine text: allowed, ${formatWidth(width - 2 * COVER.spineTextClearance, 'in')} wide after the ${COVER.spineTextClearance}\u00A0in clearance on each side`,
        'https://example.com/kdp-spine-calculator?pages=121&paper=cream&trim=6x9',
      ].join('\n'),
    );
  });

  it('leads with the chosen unit and says when spine text is not allowed', () => {
    const value = settings({ pages: '40', units: 'mm' });
    const outcome = calculateSpine(value);
    if (!outcome.ok) throw new Error('expected a result');
    const lines = spineSummary(outcome.result, value, 'https://example.com/x').split('\n');
    const width = spineWidth(40, 'black-white');
    expect(lines[0]).toBe(
      `Spine width: ${formatWidth(width, 'mm')} (${formatWidth(width, 'in')}, ${spinePixels(width)}\u00A0px at ${COVER.minImageDpi}\u00A0DPI)`,
    );
    expect(lines[2]).toBe(`Spine text: not allowed below ${COVER.spineTextMinPages}\u00A0pages`);
  });
});

describe('spineAnnouncement', () => {
  it('reads out the width in the chosen unit and the spine text rule', () => {
    const outcome = calculateSpine(settings({ pages: '200' }));
    const width = spineWidth(200, 'black-white');
    expect(spineAnnouncement(outcome, 'in')).toBe(`Spine width ${formatWidth(width, 'in')}. Spine text allowed.`);
  });

  it('mentions the rounding for odd counts and reads out errors', () => {
    const odd = calculateSpine(settings({ pages: '41' }));
    expect(spineAnnouncement(odd, 'mm')).toBe(
      `Spine width ${formatWidth(spineWidth(42, 'black-white'), 'mm')} for 42\u00A0pages. Spine text not allowed.`,
    );
    const error = calculateSpine(settings({ pages: '' }));
    expect(spineAnnouncement(error, 'in')).toBe('Enter the number of pages in your book.');
  });
});

describe('spineTableRows', () => {
  const rows = spineTableRows();

  it('runs from the KDP minimum to the highest maximum, in order', () => {
    const allLimits = PAPERBACK_TRIMS.trims.map((t) => t.pageLimits['black-white']!);
    expect(rows[0]!.pages).toBe(Math.min(...allLimits.map((l) => l.min)));
    expect(rows.at(-1)!.pages).toBe(Math.max(...allLimits.map((l) => l.max)));
    expect(rows.map((r) => r.pages)).toEqual([...rows.map((r) => r.pages)].sort((a, b) => a - b));
  });

  it('includes the page counts either side of the spine text minimum', () => {
    const pages = rows.map((r) => r.pages);
    expect(pages).toContain(COVER.spineTextMinPages - 1);
    expect(pages).toContain(COVER.spineTextMinPages + 1);
  });

  it('matches spineWidth() and the spine text rule for every row', () => {
    const creamMax = Math.max(...PAPERBACK_TRIMS.trims.map((t) => t.pageLimits['black-cream']!.max));
    for (const row of rows) {
      expect(row.pages % 2).toBe(0);
      expect(row.white).toBe(spineWidth(row.pages, 'black-white'));
      expect(row.cream).toBe(row.pages <= creamMax ? spineWidth(row.pages, 'black-cream') : null);
      expect(row.spineText).toBe(row.pages >= COVER.spineTextMinPages);
    }
  });
});
