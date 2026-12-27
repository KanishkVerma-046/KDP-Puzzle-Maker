import { beforeAll, describe, expect, it } from 'vitest';
import { generateWordSearch } from '@lib/puzzles';
import { wordSearchPage } from '@lib/tools/wordsearch-page';
import { elementProblems, loadFontBytes } from './__tests__/harness';
import { addPageOfSize, createDocument } from './document';
import type { FontBytes } from './fonts';
import { printableLayout } from './printable-layout';
import { drawAnswerThumbnail, thumbnailBoxes } from './thumbnail';
import { drawWordSearch, fitWordSearch, wordSearchSpec } from './wordsearch';

const words = ['Tiger', 'Zebra', 'Camel', 'Otter', 'Giraffe', 'Panda'];
const plain = generateWordSearch({ words, size: 12, directions: ['E', 'S'], seed: 3 });
const result = generateWordSearch({ words, size: 12, directions: ['E', 'S'], seed: 3, message: 'Every big cat loves a long afternoon nap, don’t you think?' });

let fonts: FontBytes;
beforeAll(() => {
  fonts = loadFontBytes();
});

async function draw(mode: 'puzzle' | 'answer', largePrint: boolean, pageSize = 'letter') {
  const doc = await createDocument({ title: 't', author: 'a', fonts, record: true });
  const layout = printableLayout(pageSize, { page: mode === 'puzzle' ? 1 : 2, credit: false, largePrint });
  const page = addPageOfSize(doc, layout.size);
  const fit = drawWordSearch(page, layout.box, result, { mode, largePrint, title: 'Cats' });
  return { fit, page, box: layout.box };
}

const texts = (page: Awaited<ReturnType<typeof draw>>['page']) => page.elements.flatMap((e) => (e.kind === 'text' ? [e.text] : [])).filter((t) => t.length > 1);

describe('hidden message on the page', () => {
  for (const largePrint of [false, true]) {
    for (const size of ['letter', '6x9']) {
      it(`shows blanks on the puzzle and the message on the answer (${size}, large print ${largePrint})`, async () => {
        const puzzle = await draw('puzzle', largePrint, size);
        const answer = await draw('answer', largePrint, size);
        expect(puzzle.fit.ok && answer.fit.ok).toBe(true);
        expect(elementProblems(puzzle.page.elements, puzzle.box, { largePrint })).toEqual([]);
        expect(elementProblems(answer.page.elements, answer.box, { largePrint })).toEqual([]);
        expect(texts(puzzle.page).join(' ')).toContain('Hidden message: read the leftover letters');
        expect(texts(puzzle.page).join(' ')).toContain('_ _ _ _ _');
        expect(texts(puzzle.page).join(' ')).not.toContain('afternoon');
        expect(texts(answer.page).join(' ')).toContain('afternoon nap, don’t you think?');
        // The answer page mirrors the puzzle page: the same grid in the same place.
        if (puzzle.fit.ok && answer.fit.ok) expect(answer.fit.layout.grid).toEqual(puzzle.fit.layout.grid);
      });
    }
  }

  it('takes no room without a message', () => {
    const box = printableLayout('letter', { page: 1, credit: false, largePrint: false }).box;
    const spec = wordSearchSpec(plain);
    expect('message' in spec).toBe(false);
    const fit = fitWordSearch(box, spec, {});
    expect(fit.ok && 'message' in fit.layout).toBe(false);
  });

  it('is in the preview exactly as on the page', async () => {
    const preview = wordSearchPage(result, { pageSize: 'letter', largePrint: false, title: 'Cats', credit: false, mode: 'puzzle' });
    const { page } = await draw('puzzle', false);
    if (!preview.ok) throw new Error(preview.error);
    expect(preview.page.texts.filter((t) => t.role === 'message').map((t) => t.text)).toEqual(texts(page).filter((t) => t.startsWith('Hidden') || t.includes('_')));
  });

  it('writes the message under a solution thumbnail', async () => {
    for (const largePrint of [false, true]) {
      const doc = await createDocument({ title: 't', author: 'a', fonts, record: true });
      const layout = printableLayout('8.5x11', { page: 1, credit: false, largePrint });
      const page = addPageOfSize(doc, layout.size);
      const cell = thumbnailBoxes(layout.box, largePrint ? 2 : 4, { largePrint })[0]!;
      const fit = drawAnswerThumbnail('wordsearch', page, cell, result, { label: 'Puzzle 1', largePrint, largePrintAnswers: 'compact' });
      expect(fit.ok ? '' : fit.error).toBe('');
      expect(texts(page).join(' ')).toContain('Every big cat');
      expect(elementProblems(page.elements, cell, { largePrint, ...(largePrint && { compactAnswers: [cell] }) })).toEqual([]);
    }
  });
});
