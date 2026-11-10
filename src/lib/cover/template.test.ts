import { describe, expect, it } from 'vitest';
import { COVER, coverSize, getTrim, normalizePageCount, PAPERBACK_TRIMS, type InkPaperId } from '@lib/kdp';
import { coverTemplate, GUIDE_NOTE, labelBox, LEGEND_ORDER, regionBox, sizeLabel, lengthLabel, drawnText, type Box } from './template';

const P = 10;
const EPS = 1e-9;
const inside = (inner: Box, outer: Box) =>
  inner.x >= outer.x - EPS &&
  inner.y >= outer.y - EPS &&
  inner.x + inner.width <= outer.x + outer.width + EPS &&
  inner.y + inner.height <= outer.y + outer.height + EPS;
const overlaps = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const CASES: [string, number, InkPaperId][] = [
  ['6x9', 120, 'black-white'],
  ['5x8', 24, 'black-white'],
  ['8.5x11', 550, 'black-cream'],
  ['8.25x6', 78, 'black-groundwood'],
  ['8.27x11.69', 730, 'black-cream'],
  ['7x10', 301, 'premium-color'],
  ['8x10', 100, 'standard-color'],
];

describe('coverTemplate() geometry matches coverSize()', () => {
  it.each(CASES)('%s, %i pages, %s', (trimId, pages, paper) => {
    const trim = getTrim(trimId);
    const t = coverTemplate({ trim, pageCount: pages, paper });
    const c = coverSize({ trim, pageCount: pages, paper });
    expect(t.binding).toBe('paperback');
    expect(t.pageCount).toBe(c.pageCount);
    expect(t.width).toBeCloseTo(c.width, P);
    expect(t.height).toBeCloseTo(c.height, P);
    expect(t.cover).toEqual({ x: 0, y: 0, width: c.width, height: c.height });
    expect(t.bleed).toBe(COVER.bleed);
    // Trim line: the cover less the bleed on every side.
    expect(t.trimBox.x).toBe(c.bleed);
    expect(t.trimBox.y).toBe(c.bleed);
    expect(t.trimBox.width).toBeCloseTo(2 * trim.width + c.spineWidth, P);
    expect(t.trimBox.height).toBeCloseTo(trim.height, P);
    // Panels: back, spine, front side by side across the trim box.
    expect(t.panels.back).toEqual({ x: c.back.x, y: c.bleed, width: trim.width, height: trim.height });
    expect(t.panels.spine.x).toBeCloseTo(c.spine.x, P);
    expect(t.panels.spine.width).toBeCloseTo(c.spineWidth, P);
    expect(t.panels.front.x).toBeCloseTo(c.front.x, P);
    expect(t.panels.front.x + t.panels.front.width + c.bleed).toBeCloseTo(c.width, P);
    expect(t.folds[0]).toBeCloseTo(c.spine.x, P);
    expect(t.folds[1]).toBeCloseTo(c.spine.x + c.spineWidth, P);
    // Bleed: four bands that cover exactly the area outside the trim box.
    const bleedArea = t.bleedArea.reduce((sum, b) => sum + b.width * b.height, 0);
    expect(bleedArea).toBeCloseTo(c.width * c.height - t.trimBox.width * t.trimBox.height, P);
    for (const band of t.bleedArea) expect(overlaps(band, t.trimBox)).toBe(false);
    // Safe zones: 0.125 in inside each panel (symmetric top to bottom, so equal to coverSize's).
    for (const side of ['back', 'front'] as const) {
      const safe = t.safeZones[side];
      const panel = t.panels[side];
      expect(safe.x).toBeCloseTo(panel.x + COVER.textSafeInset, P);
      expect(safe.y).toBeCloseTo(panel.y + COVER.textSafeInset, P);
      expect(safe.width).toBeCloseTo(panel.width - 2 * COVER.textSafeInset, P);
      expect(safe.height).toBeCloseTo(c.safeZones[side].height, P);
    }
    // Spine text area: coverSize's spine safe zone, or none.
    expect(t.spineText.allowed).toBe(c.spineText.allowed);
    expect(t.spineText.minPages).toBe(79);
    if (c.safeZones.spine) {
      expect(t.spineText.area!.x).toBeCloseTo(c.spine.x + COVER.spineTextClearance, P);
      expect(t.spineText.area!.width).toBeCloseTo(c.spineWidth - 2 * COVER.spineTextClearance, P);
    } else {
      expect(t.spineText.area).toBeNull();
    }
    // Barcode: KDP's 2 × 1.2 in box in the lower right of the back cover's safe zone.
    expect(t.barcode.width).toBe(2);
    expect(t.barcode.height).toBe(1.2);
    expect(t.barcode.x + t.barcode.width).toBeCloseTo(t.safeZones.back.x + t.safeZones.back.width, P);
    expect(t.barcode.y + t.barcode.height).toBeCloseTo(t.safeZones.back.y + t.safeZones.back.height, P);
    // Pixels at 300 DPI, rounded up.
    expect(t.pixels).toEqual({ width: Math.ceil(c.width * 300 - 1e-6), height: Math.ceil(c.height * 300 - 1e-6), dpi: 300 });
  });

  it('6 × 9, 120 pages, white: 12.5202 × 9.25 in, 3757 × 2775 px', () => {
    const t = coverTemplate({ trim: getTrim('6x9'), pageCount: 120, paper: 'black-white' });
    expect(t.width).toBeCloseTo(12.52024, P);
    expect(t.pixels).toEqual({ width: 3757, height: 2775, dpi: 300 });
    const texts = t.labels.map((l) => drawnText(l.text));
    expect(texts).toContain('Back cover');
    expect(texts).toContain('Front cover');
    expect(texts.join(' ')).toContain('12.5202 × 9.25 in (318.01 × 234.95 mm)');
    expect(texts.join(' ')).toContain('3757 × 2775 px at 300 DPI');
    expect(texts).toContain('Spine 0.2702 in (6.86 mm)');
  });

  it('uses the even page count KDP prints', () => {
    const t = coverTemplate({ trim: getTrim('6x9'), pageCount: 121, paper: 'black-white' });
    expect(t.pageCount).toBe(122);
  });

  it('says there is no spine text below 79 pages, and draws no spine text area', () => {
    const t = coverTemplate({ trim: getTrim('6x9'), pageCount: 78, paper: 'black-white' });
    expect(t.spineText.allowed).toBe(false);
    expect(t.spineText.area).toBeNull();
    expect(t.labels.map((l) => drawnText(l.text)).join(' ')).toMatch(/no spine text below 79 pages/);
  });

  it('labels dimensions in inches and mm', () => {
    expect(drawnText(sizeLabel(6, 9))).toBe('6 × 9 in (152.4 × 228.6 mm)');
    expect(drawnText(lengthLabel(0.125))).toBe('0.125 in (3.18 mm)');
  });
});

describe('coverTemplate() labels fit', () => {
  // Every trim, at its smallest, a spine-text and its largest page count, on every paper it allows.
  const all = PAPERBACK_TRIMS.trims.flatMap((trim) =>
    (Object.entries(trim.pageLimits) as [InkPaperId, { min: number; max: number } | null][])
      .filter(([, limits]) => limits)
      .flatMap(([paper, limits]) =>
        [limits!.min, 80, limits!.max].map((pages) => [trim.id, normalizePageCount(pages, trim, paper).pageCount, paper] as const),
      ),
  );

  it.each(all)('%s, %i pages, %s', (trimId, pages, paper) => {
    const t = coverTemplate({ trim: getTrim(trimId), pageCount: pages, paper });
    for (const label of t.labels) {
      expect(label.size, label.text).toBeGreaterThanOrEqual(7);
      expect(inside(labelBox(label), regionBox(t, label.region)), `${label.text} in ${label.region}`).toBe(true);
    }
    // Back-cover text stays clear of the barcode area, and labels don't overlap each other.
    const back = t.labels.filter((l) => l.region === 'back').map(labelBox);
    for (const box of back) expect(overlaps(box, t.barcode)).toBe(false);
    const flat = t.labels.filter((l) => l.region !== 'spine');
    const boxes = flat.map(labelBox);
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) expect(overlaps(boxes[i]!, boxes[j]!), `${flat[i]!.text} / ${flat[j]!.text}`).toBe(false);
    }
    // Every legend area is listed once, with its swatch inside the front safe zone.
    expect(t.legend.map((e) => e.area)).toEqual(LEGEND_ORDER);
    for (const entry of t.legend) expect(inside(entry.swatch, t.safeZones.front)).toBe(true);
  });

  it('prints the guide note on every template', () => {
    for (const [trimId, pages, paper] of CASES) {
      const t = coverTemplate({ trim: getTrim(trimId), pageCount: pages, paper });
      const note = t.labels.filter((l) => l.region === 'back' && l.weight === 500 && l.size === 8).map((l) => drawnText(l.text)).join(' ');
      expect(note).toBe(GUIDE_NOTE);
    }
  });
});
