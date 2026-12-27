import { beforeAll, describe, expect, it } from 'vitest';
import { generateWordSearch } from '@lib/puzzles';
import { wordSearchPage } from '@lib/tools/wordsearch-page';
import { elementProblems, loadFontBytes } from './__tests__/harness';
import { addPageOfSize, createDocument } from './document';
import type { FontBytes } from './fonts';
import { printableLayout } from './printable-layout';
import { drawAnswerThumbnail, thumbnailBoxes } from './thumbnail';
import { drawWordSearch, fitWordSearch, wordSearchSpec } from './wordsearch';

const words = ['Tiger', 'Zebra', 'Camel', 'Otter', 'Giraffe', 'Panda', 'Ice Cream', 'Walrus'];
const result = generateWordSearch({ words, size: 13, directions: ['E', 'S'], seed: 3 });
const clues = Object.fromEntries(
  ['TIGER', 'ZEBRA', 'CAMEL', 'OTTER', 'GIRAFFE', 'PANDA', 'ICECREAM', 'WALRUS'].map((w, i) => [w, `Riddle ${i + 1}: a rather long description that has to wrap onto a second line, at least on a narrow page`]),
);

let fonts: FontBytes;
beforeAll(() => {
  fonts = loadFontBytes();
});

const brief = Object.fromEntries(Object.keys(clues).map((w, i) => [w, `Riddle ${i + 1}:`]));

async function draw(mode: 'puzzle' | 'answer', largePrint: boolean, pageSize: string, map = largePrint ? brief : clues) {
  const doc = await createDocument({ title: 't', author: 'a', fonts, record: true });
  const layout = printableLayout(pageSize, { page: mode === 'puzzle' ? 1 : 2, credit: false, largePrint });
  const page = addPageOfSize(doc, layout.size);
  const fit = drawWordSearch(page, layout.box, result, { mode, largePrint, title: 'Cats', clues: map });
  return { fit, page, box: layout.box };
}
const joined = (page: Awaited<ReturnType<typeof draw>>['page']) => page.elements.flatMap((e) => (e.kind === 'text' && e.text.length > 1 ? [e.text] : [])).join(' ');

describe('clues on the page', () => {
  for (const largePrint of [false, true]) {
    for (const size of ['letter', '8.5x11', '6x9']) {
      it(`prints numbered clues, and words only on the answer page (${size}, large print ${largePrint})`, async () => {
        const puzzle = await draw('puzzle', largePrint, size);
        const answer = await draw('answer', largePrint, size);
        expect(puzzle.fit.ok ? '' : puzzle.fit.error).toBe('');
        expect(answer.fit.ok).toBe(true);
        expect(elementProblems(puzzle.page.elements, puzzle.box, { largePrint })).toEqual([]);
        expect(elementProblems(answer.page.elements, answer.box, { largePrint })).toEqual([]);
        const shown = joined(puzzle.page);
        for (let i = 1; i <= words.length; i++) expect(shown).toContain(`Riddle ${i}:`);
        for (const word of words) expect(shown.toUpperCase()).not.toContain(word.toUpperCase());
        const key = joined(answer.page);
        words.forEach((word, i) => expect(key).toContain(`${word}: Riddle ${i + 1}:`));
        if (puzzle.fit.ok && answer.fit.ok) expect(answer.fit.layout.grid).toEqual(puzzle.fit.layout.grid);
      });
    }
  }

  it('changes nothing without clues', () => {
    const box = printableLayout('letter', { page: 1, credit: false, largePrint: false }).box;
    const spec = wordSearchSpec(result);
    expect('clues' in spec).toBe(false);
    const fit = fitWordSearch(box, spec, {});
    expect(fit.ok && 'clues' in fit.layout).toBe(false);
  });

  it('is in the preview exactly as on the page', async () => {
    const preview = wordSearchPage(result, { pageSize: 'letter', largePrint: false, title: 'Cats', credit: false, mode: 'puzzle', clues });
    const { page } = await draw('puzzle', false, 'letter');
    if (!preview.ok) throw new Error(preview.error);
    const drawn = page.elements.flatMap((e) => (e.kind === 'text' && e.text.length > 1 && e.text !== 'Cats' ? [e.text] : []));
    expect(preview.page.texts.filter((t) => t.role === 'clue').map((t) => t.text)).toEqual(drawn);
  });

  it('refuses in words, never shrinking the grid or dropping a clue', () => {
    const box = printableLayout('6x9', { page: 1, credit: false, largePrint: true }).box;
    const map = Object.fromEntries(Object.keys(clues).map((w) => [w, 'very long clue text '.repeat(7)]));
    const fit = fitWordSearch(box, wordSearchSpec(result, map), { largePrint: true });
    expect(fit.ok ? '' : fit.error).toMatch(/clues/i);
    expect(fit.ok ? '' : fit.error).toMatch(/[Ss]horten/);
  });

  it('cuts a single word too long for the line rather than overflowing', async () => {
    const map = { ...clues, TIGER: 'x'.repeat(150) };
    const drawn = await draw('puzzle', false, 'letter', map);
    expect(drawn.fit.ok).toBe(true);
    expect(elementProblems(drawn.page.elements, drawn.box, {})).toEqual([]);
    expect(joined(drawn.page).replace(/ /g, '')).toContain('x'.repeat(40));
  });

  it('pairs each word with its clue under a solution thumbnail', async () => {
    for (const largePrint of [false, true]) {
      const doc = await createDocument({ title: 't', author: 'a', fonts, record: true });
      const layout = printableLayout('8.5x11', { page: 1, credit: false, largePrint });
      const page = addPageOfSize(doc, layout.size);
      const cell = thumbnailBoxes(layout.box, 1, { largePrint })[0]!;
      const short = Object.fromEntries(Object.keys(clues).map((w, i) => [w, `Riddle ${i + 1}`]));
      const fit = drawAnswerThumbnail('wordsearch', page, cell, result, { label: 'Puzzle 1', largePrint, largePrintAnswers: 'compact', clues: short });
      expect(fit.ok ? '' : fit.error).toBe('');
      words.forEach((word, i) => expect(joined(page)).toContain(`${word}: Riddle ${i + 1}`));
      expect(elementProblems(page.elements, cell, { largePrint, ...(largePrint && { compactAnswers: [cell] }) })).toEqual([]);
    }
  });
});
