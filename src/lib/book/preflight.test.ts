import { describe, expect, it } from 'vitest';
import {
  coverSize,
  getTrim,
  gutterFor,
  inkPaperPhrase,
  MARGIN_ALLOWANCES,
  marginsFor,
  normalizePageCount,
  outsideMarginFor,
  spineTextAllowed,
  spineWidth,
  validateInterior,
} from '@lib/kdp';
import { parseBookSearch } from '@lib/tools/book';
import { loadWordLists } from '@lib/wordlists/catalog';
import { layoutBook } from './layout';
import { preflightBook } from './preflight';
import { defaultBookSpec, defaultSection, type BookSpec, type SectionSpec } from './spec';

const wordLists = Object.fromEntries(loadWordLists().map((list) => [list.id, list]));
const context = { wordLists, year: 2026 };
const book = (patch: Partial<BookSpec>): BookSpec => ({ ...defaultBookSpec(), ...patch });
const section = (type: SectionSpec['type'], id: string, patch: Partial<SectionSpec> = {}) => ({ ...defaultSection(type, id), ...patch }) as SectionSpec;

const SPECS: { name: string; spec: BookSpec }[] = [
  { name: 'the default book', spec: defaultBookSpec() },
  {
    name: 'a mixed 6 × 9 book on cream with bleed and minimum margins',
    spec: book({
      trim: '6x9',
      paper: 'black-cream',
      bleed: true,
      margins: 'minimum',
      sections: [section('wordsearch', 's1', { count: 60, gridSize: 13 }), section('sudoku', 's2', { count: 90, perPage: 4 }), section('maze', 's3', { count: 40, perPage: 2, audience: 'adults' })],
    }),
  },
  {
    // An odd count before rounding, and too thin for spine text.
    name: 'a short book rounded up to even',
    spec: book({ startOnRight: false, frontMatter: { title: true, copyright: true, belongsTo: false, howToPlay: false }, solutions: { include: true, perPage: 6 }, sections: [section('sudoku', 's1', { count: 21 })] }),
  },
  {
    name: 'a book over KDP’s page limit',
    spec: book({ sections: [section('sudoku', 's1', { count: 500 }), section('maze', 's2', { count: 500 })], paper: 'black-cream' }),
  },
  { name: 'a large-print book', spec: book({ largePrint: true, trim: '8x10', sections: [section('sudoku', 's1', { count: 40, perPage: 2 }), section('maze', 's2', { count: 20 })] }) },
];

describe.each(SPECS)('preflightBook: $name', ({ spec }) => {
  const layout = layoutBook(spec, context);
  const report = preflightBook(layout);
  const trim = getTrim(layout.spec.trim);
  const { pageCount, plan } = layout;

  it('gives the trim, paper, bleed and the layout’s page size', () => {
    expect(report.trim).toEqual({ id: trim.id, label: trim.label, width: trim.width, height: trim.height });
    expect(report.paper.id).toBe(layout.spec.paper);
    expect(report.bleed).toBe(layout.spec.bleed);
    expect(report.pageSize).toEqual(layout.pageSize);
  });

  it('counts the final pages, the page rounding added and every blank page', () => {
    expect(report.pages.total).toBe(pageCount);
    expect(report.pages.total).toBe(layout.pages.length);
    expect(report.pages.beforeRounding).toBe(plan.pagesBeforeRounding);
    expect(report.pages.addedByRounding).toBe(pageCount % 2 === 0 && plan.pagesBeforeRounding % 2 === 1 ? 1 : 0);
    if (plan.issues.length === 0) expect(report.pages.addedByRounding).toBe(normalizePageCount(plan.pagesBeforeRounding, trim, layout.spec.paper).addedBlankPages);
    expect(report.pages.blank).toBe(layout.pages.filter((p) => p.kind === 'blank').length);
    expect(report.pages.limits).toEqual(plan.limits);
  });

  it('names the margin profile and gives the margins used next to KDP’s minimums', () => {
    const { margins } = report;
    expect({ top: margins.top, bottom: margins.bottom, outside: margins.outside, inside: margins.inside }).toEqual(layout.margins);
    expect(margins.profile).toBe(layout.spec.margins);
    expect(margins.profileName).toMatch(layout.spec.margins === 'minimum' ? /^KDP minimum$/ : /^Recommended/);
    if (plan.issues.length === 0) {
      const extra = layout.spec.margins === 'recommended' ? MARGIN_ALLOWANCES : { edge: 0, gutter: 0 };
      expect(margins.inside).toBeCloseTo(gutterFor(pageCount) + extra.gutter, 9);
      expect(margins.outside).toBeCloseTo(outsideMarginFor({ bleed: layout.spec.bleed }) + extra.edge, 9);
      expect(margins.kdpMinimum).toEqual(marginsFor({ pageCount, bleed: layout.spec.bleed, profile: 'minimum' }));
    }
  });

  it('gives the spine, spine text rule and full cover size, and the cover calculator opened for them', () => {
    if (plan.issues.length > 0) {
      expect([report.spine, report.cover, report.coverCalculator]).toEqual([null, null, null]);
      expect(report.checklist[2]).toMatch(/^Fix the page count/);
      return;
    }
    const cover = coverSize({ trim, pageCount, paper: layout.spec.paper });
    expect(report.spine!.width).toBe(spineWidth(pageCount, layout.spec.paper));
    expect(report.spine!.width).toBe(plan.spineWidth);
    expect(report.spine!.textAllowed).toBe(spineTextAllowed(pageCount).allowed);
    expect(report.cover).toEqual({ width: cover.width, height: cover.height, bleed: cover.bleed });
    const { href, params } = report.coverCalculator!;
    expect(params).toEqual({ trim: trim.id, pages: pageCount, paper: layout.spec.paper });
    const [path, search] = href.split('?');
    expect(path).toBe('/kdp-cover-calculator');
    expect(parseBookSearch(`?${search}`)).toMatchObject({ trim: trim.id, pages: String(pageCount), paper: layout.spec.paper });
  });

  it('carries the interior check and every layout issue, grouped as blocking or warning', () => {
    const interior = validateInterior({ trim, pageCount, paper: layout.spec.paper, bleed: layout.spec.bleed, pageSize: layout.pageSize, margins: layout.margins });
    expect(report.interior).toEqual({ ok: interior.ok, issues: interior.issues });
    expect(report.issues.blocking).toEqual(layout.issues.filter((i) => i.severity === 'error'));
    expect(report.issues.warnings).toEqual(layout.issues.filter((i) => i.severity === 'note'));
    expect(report.ok).toBe(report.issues.blocking.length === 0);
  });

  it('ends with the KDP upload checklist for this trim, paper and cover', () => {
    expect(report.checklist).toHaveLength(5);
    expect(report.checklist[0]).toContain(layout.spec.bleed ? ': bleed.' : ': no bleed.');
    expect(report.checklist[1]).toContain(`${trim.label}, ${inkPaperPhrase(layout.spec.paper)}`);
    if (report.cover) expect(report.checklist[2]).toContain(`for ${pageCount} pages`);
    expect(report.checklist.slice(3).join(' ')).toMatch(/previewer.*proof/);
  });
});

describe('preflightBook examples', () => {
  it('a short book: rounding adds a page, and spine text isn’t allowed yet', () => {
    const report = preflightBook(layoutBook(SPECS[2]!.spec, context));
    expect(report.pages.addedByRounding).toBe(1);
    expect(report.spine!.textAllowed).toBe(false);
    expect(report.issues.warnings.map((i) => i.code)).toEqual(['blank-pages']);
  });

  it('a book over the limit: blocked, with the page-count issue', () => {
    const report = preflightBook(layoutBook(SPECS[3]!.spec, context));
    expect(report.ok).toBe(false);
    expect(report.issues.blocking.map((i) => i.code)).toContain('page-count-too-high');
  });
});
