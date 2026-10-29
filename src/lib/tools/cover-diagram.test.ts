import { describe, expect, it } from 'vitest';
import { coverSize, getTrim, type InkPaperId } from '@lib/kdp';
import { formatWidth } from './book';
import { barcodeGuide } from './cover';
import { coverDiagram, coverDiagramDescription, DIAGRAM_WIDTHS, type DiagramVariant } from './cover-diagram';

const P = 8;
const layoutFor = (trim: string, pageCount: number, paper: InkPaperId = 'black-white') =>
  coverSize({ trim: getTrim(trim), pageCount, paper });
const variants: DiagramVariant[] = ['compact', 'full'];

describe('coverDiagram', () => {
  it.each(variants)('%s: panel x positions and widths are coverSize() to scale', (variant) => {
    for (const layout of [layoutFor('6x9', 120), layoutFor('8.5x11', 550, 'black-cream'), layoutFor('8.25x6', 24)]) {
      const d = coverDiagram(layout, 'in', variant);
      const x = (inches: number) => d.cover.x + inches * d.scale;
      expect(d.width).toBe(DIAGRAM_WIDTHS[variant]);
      expect(d.cover.width).toBeCloseTo(layout.width * d.scale, P);
      expect(d.cover.height).toBeCloseTo(layout.height * d.scale, P);
      for (const panel of ['back', 'spine', 'front'] as const) {
        expect(d[panel].x, panel).toBeCloseTo(x(layout[panel].x), P);
        expect(d[panel].width, panel).toBeCloseTo(layout[panel].width * d.scale, P);
        expect(d[panel].y).toBeCloseTo(d.cover.y + layout.bleed * d.scale, P);
      }
      expect(d.folds).toEqual([d.spine.x, d.spine.x + d.spine.width]);
      expect(d.cover.x + d.cover.width).toBeLessThanOrEqual(d.width);
      expect(d.cover.y + d.cover.height).toBeLessThanOrEqual(d.height);
    }
  });

  it('flips safe zones and the barcode box from bottom-up inches to top-down pixels', () => {
    const layout = layoutFor('6x9', 120);
    const d = coverDiagram(layout, 'in', 'full');
    const top = (rect: { y: number; height: number }) => d.cover.y + (layout.height - rect.y - rect.height) * d.scale;
    expect(d.safe.back.x).toBeCloseTo(d.cover.x + layout.safeZones.back.x * d.scale, P);
    expect(d.safe.back.y).toBeCloseTo(top(layout.safeZones.back), P);
    expect(d.safe.front.width).toBeCloseTo(layout.safeZones.front.width * d.scale, P);
    expect(d.safe.spine!.x).toBeCloseTo(d.cover.x + layout.safeZones.spine!.x * d.scale, P);
    const box = barcodeGuide(layout);
    expect(d.barcode.x).toBeCloseTo(d.cover.x + box.x * d.scale, P);
    expect(d.barcode.y).toBeCloseTo(top(box), P);
    expect(d.barcode.width).toBeCloseTo(2 * d.scale, P);
  });

  it('has no spine text area when spine text is not allowed, and says so in the spine label', () => {
    const d = coverDiagram(layoutFor('6x9', 40), 'in', 'compact');
    expect(d.safe.spine).toBeNull();
    expect(d.spineLabel.text).toBe(`Spine ${formatWidth(40 * 0.002252, 'in')}, no text`);
    expect(coverDiagram(layoutFor('6x9', 40), 'in', 'full').spineLabel.text).toMatch(/, no spine text$/);
  });

  it('labels the full width, the height and the spine in the chosen unit', () => {
    const layout = layoutFor('6x9', 120);
    const d = coverDiagram(layout, 'mm', 'compact');
    expect(d.dimensions.map((dim) => dim.label.text)).toEqual([
      formatWidth(layout.width, 'mm'),
      formatWidth(layout.height, 'mm'),
    ]);
    expect(d.spineLabel.text).toBe(`Spine ${formatWidth(layout.spineWidth, 'mm')}`);
    expect(d.spineLabel.x).toBeCloseTo(d.spine.x + d.spine.width / 2, P);
  });

  it('adds the back and front panel widths on the full diagram', () => {
    const layout = layoutFor('8x10', 200, 'black-cream');
    const labels = coverDiagram(layout, 'in', 'full').dimensions.map((dim) => dim.label.text);
    expect(labels).toEqual(['8\u00A0in', '8\u00A0in', formatWidth(layout.width, 'in'), formatWidth(layout.height, 'in')]);
  });
});

describe('coverDiagramDescription', () => {
  it('states every number the diagram shows', () => {
    const layout = layoutFor('6x9', 120);
    expect(coverDiagramDescription(layout, 'in')).toBe(
      'Full cover 12.5202\u00A0× 9.25\u00A0in, with 0.125\u00A0in of bleed on every outside edge. Left to right: ' +
        'back cover 6\u00A0in, spine 0.2702\u00A0in, front cover 6\u00A0in, each 9\u00A0in tall. Dashed safe zones sit ' +
        '0.125\u00A0in inside the trim and fold lines; the spine text area is 0.1452\u00A0in wide. The barcode ' +
        'box, 2\u00A0× 1.2\u00A0in, sits in the lower right of the back cover.',
    );
  });

  it('says when the spine is too thin for text', () => {
    expect(coverDiagramDescription(layoutFor('6x9', 40), 'in')).toContain('no spine text below 79\u00A0pages');
  });
});
