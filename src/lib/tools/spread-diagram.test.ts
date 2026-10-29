import { describe, expect, it } from 'vitest';
import { contentBox, getTrim, interiorPageSize, ptToIn } from '@lib/kdp';
import { calculateMargins, MARGIN_DEFAULTS, type MarginResult, type MarginSettings } from './margins';
import { spreadDiagram, spreadDiagramDescription, SPREAD_WIDTHS, type SpreadVariant } from './spread-diagram';

const P = 8;
const variants: SpreadVariant[] = ['compact', 'full'];

function result(overrides: Partial<MarginSettings> = {}): MarginResult {
  const outcome = calculateMargins({ ...MARGIN_DEFAULTS, ...overrides });
  if (!outcome.ok) throw new Error(outcome.message);
  return outcome.result;
}

const cases: Partial<MarginSettings>[] = [
  {},
  { trim: '8.5x11', pages: '300', bleed: true },
  { trim: '5x8', pages: '24', profile: 'minimum' },
  { trim: '8.25x6', pages: '700', bleed: true, profile: 'minimum' },
  { trim: '8.5x8.5', pages: '151' },
];

describe('spreadDiagram', () => {
  it.each(variants)('%s: each live area is contentBox() to scale, measured from its own PDF page', (variant) => {
    for (const overrides of cases) {
      const r = result(overrides);
      const d = spreadDiagram(r, 'in', variant);
      const trim = getTrim(r.trim.id);
      const page = interiorPageSize(trim, { bleed: r.bleed });
      expect(d.width).toBe(SPREAD_WIDTHS[variant]);
      for (const [side, pageNumber] of [
        ['left', 2],
        ['right', 1],
      ] as const) {
        const box = contentBox({ trim, pageCount: r.printedPages, pageNumber, bleed: r.bleed, profile: r.profile });
        const { live, page: drawn } = d[side];
        expect(drawn.width).toBeCloseTo(page.width * d.scale, P);
        expect(drawn.height).toBeCloseTo(page.height * d.scale, P);
        expect(live.x - drawn.x).toBeCloseTo(ptToIn(box.x) * d.scale, P);
        // SVG y runs down: the gap above the live area is the top margin.
        expect(drawn.y + drawn.height - (live.y + live.height)).toBeCloseTo(ptToIn(box.y) * d.scale, P);
        expect(live.width).toBeCloseTo(ptToIn(box.width) * d.scale, P);
        expect(live.height).toBeCloseTo(ptToIn(box.height) * d.scale, P);
      }
      expect(d.spread.x).toBeGreaterThanOrEqual(0);
      expect(d.spread.x + d.spread.width).toBeLessThanOrEqual(d.width + 1e-9);
      expect(d.spread.y + d.spread.height).toBeLessThan(d.height);
    }
  });

  it('mirrors the pages across the fold, gutters on the inside edges', () => {
    const r = result({ bleed: true, profile: 'minimum', pages: '400' });
    const d = spreadDiagram(r, 'in', 'full');
    expect(d.left.page.x + d.left.page.width).toBeCloseTo(d.fold, P);
    expect(d.right.page.x).toBeCloseTo(d.fold, P);
    expect(d.fold - (d.left.live.x + d.left.live.width)).toBeCloseTo(r.margins.minimum.inside * d.scale, P);
    expect(d.right.live.x - d.fold).toBeCloseTo(r.margins.minimum.inside * d.scale, P);
    expect(d.left.live.x - d.left.page.x).toBeCloseTo(r.margins.minimum.outside * d.scale, P);
    const rightEdge = d.right.page.x + d.right.page.width;
    expect(rightEdge - (d.right.live.x + d.right.live.width)).toBeCloseTo(r.margins.minimum.outside * d.scale, P);
    expect(d.left.gutter).toMatchObject({ x: d.left.live.x + d.left.live.width });
    expect(d.left.gutter.width).toBeCloseTo(d.right.gutter.width, P);
    // The trim sits inside the bleed on the outside edges only.
    expect(d.left.trim.x - d.left.page.x).toBeCloseTo(0.125 * d.scale, P);
    expect(d.right.trim.x).toBeCloseTo(d.fold, P);
    expect(d.left.trim.y - d.left.page.y).toBeCloseTo(0.125 * d.scale, P);
  });

  it('draws bleed strips only when bleed is on', () => {
    expect(spreadDiagram(result(), 'in', 'compact').bleed).toEqual([]);
    const strips = spreadDiagram(result({ bleed: true }), 'in', 'compact').bleed;
    expect(strips).toHaveLength(4);
  });

  it('labels the outside margins and the gutter in the chosen unit', () => {
    const d = spreadDiagram(result({ units: 'mm' }), 'mm', 'compact');
    expect(d.dimensions.map((dim) => dim.label.text)).toEqual([
      'Outside 12.7\u00A0mm',
      'Gutter 12.7\u00A0mm each side',
      'Outside 12.7\u00A0mm',
    ]);
    expect(d.left.liveLabels.map((l) => l.text)).toEqual(['Live area']);
    expect(spreadDiagram(result(), 'in', 'full').right.liveLabels.map((l) => l.text)).toEqual(['Live area', '5\u00A0× 8\u00A0in']);
  });

  it('caps the height of tall and square trims', () => {
    const d = spreadDiagram(result({ trim: '8.5x8.5' }), 'in', 'full');
    expect(d.spread.height).toBeLessThanOrEqual(360 + 1e-9);
    expect(d.spread.x + d.spread.width / 2).toBeCloseTo(d.width / 2, P);
  });
});

describe('spreadDiagramDescription', () => {
  it('states the margins, live area and bleed it draws', () => {
    expect(spreadDiagramDescription(result({ bleed: true }), 'in')).toBe(
      'Two facing pages of 6\u00A0× 9\u00A0in: a left-hand (even) page and a right-hand (odd) page meeting at the fold. ' +
        'Bleed adds 0.125\u00A0in on the top, bottom and outside edge of each page. Each page has a 0.5\u00A0in gutter on ' +
        'the edge at the fold and 0.625\u00A0in margins on the outside, top and bottom, leaving a live area of ' +
        '5\u00A0× 8\u00A0in. The gutters mirror each other across the fold.',
    );
  });
});
