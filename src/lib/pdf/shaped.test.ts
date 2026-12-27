import { beforeAll, describe, expect, it, vi } from 'vitest';
import { generateWordSearch } from '@lib/puzzles';
import { SHAPE_IDS, shapeCells } from '@lib/puzzles/wordsearch/shapes';
import { wordSearchPage } from '@lib/tools/wordsearch-page';
import { elementProblems, loadFontBytes } from './__tests__/harness';
import { addPageOfSize, createDocument } from './document';
import type { FontBytes } from './fonts';
import { printableLayout } from './printable-layout';
import { drawAnswerThumbnail, thumbnailBoxes } from './thumbnail';
import { drawWordSearch, fitWordSearch, wordSearchSpec } from './wordsearch';

const words = ['Tiger', 'Zebra', 'Camel', 'Otter', 'Panda'];
const make = (shape: (typeof SHAPE_IDS)[number]) => generateWordSearch({ words, size: 15, shape, directions: ['E', 'S', 'SE', 'NE'], seed: 3 });

let fonts: FontBytes;
beforeAll(() => {
  fonts = loadFontBytes();
});

describe.each(SHAPE_IDS)('%s on the page', (shape) => {
  const result = make(shape);

  it.each([
    ['letter', false],
    ['8.5x11', true],
  ])('draws only the shape’s letters inside its outline, puzzle and answer (%s, large print %s)', async (pageSize, largePrint) => {
    for (const mode of ['puzzle', 'answer'] as const) {
      const doc = await createDocument({ title: 't', author: 'a', fonts, record: true });
      const layout = printableLayout(pageSize, { page: mode === 'puzzle' ? 1 : 2, credit: false, largePrint });
      const page = addPageOfSize(doc, layout.size);
      const rect = vi.spyOn(page, 'rect');
      const fit = drawWordSearch(page, layout.box, result, { mode, largePrint, title: 'Cats', gridLines: true });
      expect(fit.ok).toBe(true);
      expect(elementProblems(page.elements, layout.box, { largePrint })).toEqual([]);
      expect(page.elements.filter((e) => e.kind === 'text' && /^[A-Z]$/.test(e.text))).toHaveLength(shapeCells(shape, 15));
      expect(rect).not.toHaveBeenCalled();
    }
  });

  it('lays out as the square grid of its size does', () => {
    const box = printableLayout('6x9', { page: 1, credit: false, largePrint: false }).box;
    const spec = wordSearchSpec(result);
    const square = generateWordSearch({ words, size: 15, directions: ['E', 'S'], seed: 3 });
    const a = fitWordSearch(box, spec, {});
    const b = fitWordSearch(box, wordSearchSpec(square), {});
    expect(a.ok && b.ok && a.layout.grid).toEqual(b.ok && b.layout.grid);
  });

  it('has the outline and the same letters in the preview', () => {
    const preview = wordSearchPage(result, { pageSize: 'letter', largePrint: false, title: 'Cats', credit: false, mode: 'puzzle' });
    if (!preview.ok) throw new Error(preview.error);
    expect(preview.page.outline).toMatch(/^M.*Z$/);
    expect(preview.page.texts.filter((t) => t.role === 'letter')).toHaveLength(shapeCells(shape, 15));
  });

  it('keeps its shape in a solution thumbnail', async () => {
    const doc = await createDocument({ title: 't', author: 'a', fonts, record: true });
    const layout = printableLayout('8.5x11', { page: 2, credit: false, largePrint: false });
    const box = thumbnailBoxes(layout.box, 4)[0]!;
    const page = addPageOfSize(doc, layout.size);
    const rect = vi.spyOn(page, 'rect');
    const fit = drawAnswerThumbnail('wordsearch', page, box, result, { label: 'Puzzle 1' });
    expect(fit.ok).toBe(true);
    expect(elementProblems(page.elements, box)).toEqual([]);
    expect(page.elements.filter((e) => e.kind === 'text' && /^[A-Z]$/.test(e.text))).toHaveLength(shapeCells(shape, 15));
    expect(rect).not.toHaveBeenCalled();
  });
});
