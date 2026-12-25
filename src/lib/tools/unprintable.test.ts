import { describe, expect, it } from 'vitest';
import { layoutBook, type BookIssue } from '@lib/book/layout';
import type { BookSpec, WordSearchSectionSpec } from '@lib/book/spec';
import { sampleBook } from './builder';
import { MAZE_DEFAULTS, sizeLimit, titleProblem as mazeProblem } from './maze';
import { perPageAllowed, SUDOKU_DEFAULTS, titleProblem as sudokuProblem } from './sudoku';
import { checkWordList, gridLimit, titleProblem, WORD_SEARCH_DEFAULTS } from './wordsearch';

const NAMED = 'The title has “🎃”, which the PDF’s fonts can’t print.';

describe('a title the PDF fonts can’t draw', () => {
  it('is named by all three makers, and nothing that measures it throws', () => {
    const title = '🎃 Fun';
    const words = ['Elephant', 'Giraffe'];
    expect(titleProblem({ ...WORD_SEARCH_DEFAULTS, title })).toContain(NAMED);
    expect(gridLimit({ ...WORD_SEARCH_DEFAULTS, title, words })).toBeGreaterThan(9);
    expect(sudokuProblem({ ...SUDOKU_DEFAULTS, title })).toContain(NAMED);
    expect(perPageAllowed({ ...SUDOKU_DEFAULTS, title }).length).toBeGreaterThan(0);
    expect(mazeProblem({ ...MAZE_DEFAULTS, title })).toContain(NAMED);
    expect(sizeLimit({ ...MAZE_DEFAULTS, title }, 1)).not.toBeNull();
  });
});

describe('typed words', () => {
  it('rejects an accented letter the large-print font can’t draw, only in large print', () => {
    expect(checkWordList(['Ĉapelo'], { size: 15 }).ok).toBe(true);
    const large = checkWordList(['Ĉapelo'], { size: 15, largePrint: true });
    expect(large.errors[0]!.message).toContain('“Ĉapelo” has “Ĉ”, which the PDF’s fonts can’t print.');
  });
  it('quotes an over-long word cut short', () => {
    const long = 'a'.repeat(100_000);
    for (const words of [[long], [long, long], [`${long}1`]]) {
      for (const { message } of checkWordList(words, { size: 15 }).errors) expect(message.length).toBeLessThan(200);
    }
  });
});

const custom = (list: string[], change: Partial<BookSpec> = {}): BookSpec => {
  const spec = { ...sampleBook(), ...change };
  const section = spec.sections[0] as WordSearchSectionSpec;
  return { ...spec, sections: [{ ...section, words: { source: 'custom', list } }] };
};
const animals = ['Elephant', 'Giraffe', 'Zebra', 'Lion', 'Tiger', 'Monkey', 'Otter', 'Badger', 'Falcon', 'Robin', 'Camel', 'Horse'];
const messages = (spec: BookSpec) => layoutBook(spec, { wordLists: {} }).issues.map((i: BookIssue) => i.message).join(' ');

describe('the book builder', () => {
  it('reports words its fonts can’t draw instead of throwing', () => {
    expect(messages(custom([...animals, 'Ωmega']))).toContain('your word list has “Ω”, which the book’s fonts can’t print.');
  });
  it('trims words as the engine does, long or short', () => {
    for (const word of ['Cat\t', 'Cat\r', '\uFEFFCat', '\u3000Cat', 'Hippopotamuses\t']) {
      expect(messages(custom([...animals, word])), JSON.stringify(word)).not.toContain('can’t print');
    }
  });
  it('cuts an over-long word short', () => {
    for (const list of [[...animals, 'a'.repeat(5000)], [...animals, `${'a'.repeat(5000)}1`]]) {
      expect(messages(custom(list)).length).toBeLessThan(600);
    }
  });
  it('notes an empty title while the title page is on, without blocking', () => {
    const issue = (spec: BookSpec) => layoutBook(spec, { wordLists: {} }).issues.find((i) => i.code === 'empty-title');
    expect(issue(custom(animals, { title: '  ' }))).toMatchObject({ severity: 'note', path: 'title' });
    expect(issue(custom(animals))).toBeUndefined();
    expect(issue(custom(animals, { title: '', frontMatter: { ...sampleBook().frontMatter, title: false } }))).toBeUndefined();
  });
  it('notes title page text that mentions solutions while they are off, without blocking', () => {
    const off = { solutions: { include: false, perPage: 4 } };
    const notes = (patch: Partial<BookSpec>) =>
      layoutBook(custom(animals, patch), { wordLists: {} })
        .issues.filter((i) => i.code === 'solutions-mentioned')
        .map(({ severity, path }) => [severity, path]);
    expect(notes({ ...off, subtitle: '60 Festive Puzzles with Solutions' })).toEqual([['note', 'subtitle']]);
    expect(notes({ ...off, title: 'Puzzles and ANSWERS', author: 'The Answer Company' })).toEqual([
      ['note', 'title'],
      ['note', 'author'],
    ]);
    expect(notes({ ...off, subtitle: 'With the solution at the back' })).toEqual([['note', 'subtitle']]);
    expect(notes({ subtitle: '60 Festive Puzzles with Solutions' })).toEqual([]);
    expect(notes({ ...off, subtitle: '60 Festive Puzzles' })).toEqual([]);
    expect(notes({ ...off, subtitle: 'with Solutions', frontMatter: { ...sampleBook().frontMatter, title: false } })).toEqual([]);
  });
});
