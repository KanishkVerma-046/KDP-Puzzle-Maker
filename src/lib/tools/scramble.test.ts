import { describe, expect, it } from 'vitest';
import { createDocument, renderPrintable } from '@lib/pdf';
import { generateScramble } from '@lib/puzzles';
import { loadFontBytes } from '@lib/pdf/__tests__/harness';
import {
  checkScrambleWords,
  cluesProblem,
  countProblem,
  fitProblem,
  fits,
  parseScrambleSearch,
  pdfFileName,
  SCRAMBLE_DEFAULTS as D,
  scrambleJobItems,
  scrambleSearch,
  shareNote,
  titleProblem,
  type ScrambleMakerSettings,
} from './scramble';
import { checkWordList } from './wordsearch';
import { scramblePages } from './scramble-page';

const WORDS = ['Elephant', 'Giraffe', 'Kangaroo', 'Penguin', 'Dolphin', 'Ice cream', 'Zèbre', 'Tiger', 'Otter', 'Panda', 'Koala', 'Camel', 'Hippopotamus', 'Yak'];
const make = (s: ScrambleMakerSettings, words = WORDS) => scrambleJobItems(s, words).map((item) => generateScramble({ ...item.options, seed: s.seed }));

describe('word scramble settings', () => {
  it('round-trips through the URL, without the title or clues', () => {
    const s: ScrambleMakerSettings = { ...D, theme: null, words: 8, puzzles: 12, perPage: 4, hint: 'clue', answerLines: false, answerPage: false, largePrint: true, pageSize: '6x9', credit: true, seed: 7, title: 'Secret', clues: 'cat: pet' };
    const search = scrambleSearch(s);
    expect(search).not.toMatch(/Secret|cat|pet/);
    expect(parseScrambleSearch(search, ['animals'])).toEqual({ ...s, title: D.title, clues: '' });
    expect(scrambleSearch(D)).toBe('?seed=2026');
  });

  it('falls back quietly on values it can’t use', () => {
    expect(parseScrambleSearch('?words=99&puzzles=0&per=3&hint=all&theme=nope&page=huge&seed=x', ['animals'])).toEqual(D);
  });

  it('names each word it can’t use', () => {
    const { errors, valid } = checkScrambleWords(['Cat', 'ox', 'Eee', 'R2D2', 'cat', 'shitake', 'a'.repeat(30) + 'b', 'dog', 'owl'], false);
    expect(valid).toEqual(['Cat', 'dog', 'owl']);
    expect(errors.map((e) => e.word)).toEqual(['ox', 'Eee', 'R2D2', 'cat', 'shitake', 'a'.repeat(30) + 'b']);
    expect(checkScrambleWords([], false).errors).toHaveLength(1);
    expect(checkScrambleWords(['cat', 'dog'], false).errors[0]!.message).toMatch(/at least 3 words/);
  });

  it('says how the list is shared out, and refuses more words a puzzle than it has', () => {
    expect(countProblem(8, 10)).toBe('The list has 8 words. Choose 8 words in each puzzle or fewer, or add 2 more words.');
    expect(countProblem(10, 10)).toBeNull();
    expect(shareNote(14, { words: 4, puzzles: 1 })).toMatch(/uses 4 of the list’s 14 words/);
    expect(shareNote(14, { words: 10, puzzles: 3 })).toMatch(/14 words for 30 places/);
    expect(shareNote(14, { words: 7, puzzles: 2 })).toBeNull();
  });

  it('asks for clues only with your own words', () => {
    expect(cluesProblem({ ...D, hint: 'clue' }, WORDS)).toMatch(/your own words/);
    expect(cluesProblem({ ...D, theme: null, hint: 'clue' }, ['cat', 'dog'])).toBe('Add a clue for “cat” and “dog”.');
    expect(cluesProblem({ ...D, theme: null, hint: 'clue', clues: 'cat: a pet\ndog: barks' }, ['cat', 'dog'])).toBeNull();
  });

  it('names the file after the title', () => {
    expect(pdfFileName('Spring words')).toBe('spring-words-word-scramble.pdf');
    expect(pdfFileName('')).toBe('word-scramble.pdf');
  });
});

describe('word scramble fit', () => {
  const tight: ScrambleMakerSettings = { ...D, pageSize: '5x8', largePrint: true, perPage: 6, words: 14, puzzles: 6, hint: 'letter' };

  it('suggests only changes that fit, and changes nothing itself', () => {
    const kept = { ...tight };
    // One change is not enough here: two are named together, and together they fit.
    expect(fitProblem(tight, WORDS)).toBe('These puzzles don’t fit the page. Choose 5 words in each puzzle, then 1 puzzle per page. Or remove “Hippopotamus” and choose 8 words in each puzzle and 1 puzzle per page.');
    expect(fits({ ...tight, perPage: 1, words: 5 }, WORDS)).toBe(true);
    expect(fits({ ...tight, perPage: 1, words: 8 }, WORDS.filter((w) => w !== 'Hippopotamus'))).toBe(true);
    expect(tight).toEqual(kept);
    const six = { ...D, words: 14, perPage: 6 as const, puzzles: 6 };
    expect(fitProblem(six, WORDS)).toBe('These puzzles don’t fit the page. Choose 4 puzzles per page, or 9 words in each puzzle.');
    expect(fits({ ...six, perPage: 4 }, WORDS) && fits({ ...six, words: 9 }, WORDS)).toBe(true);
    expect(fitProblem(D, WORDS)).toBeNull();
  });

  it('suggests another page for a word too long, and a shorter title for a title too long', () => {
    const long = ['cat', 'dog', 'owl', 'abcdefghijklmnopqrstuvwxyzabcd'];
    const small = { ...D, pageSize: '5x8', largePrint: true, words: 4 };
    expect(fitProblem(small, long)).toBe('These puzzles don’t fit the page. Choose the Letter page size, or large print off.');
    expect(fits({ ...small, pageSize: 'letter' }, long) && fits({ ...small, largePrint: false }, long)).toBe(true);
    const title = { ...D, pageSize: '5x8', largePrint: true, title: 'A very long title for a very small page indeed yes' };
    expect(titleProblem(title)).toMatch(/too long/);
    expect(titleProblem(D)).toBeNull();
  });
});

describe('word scramble fit with a very long word', () => {
  const animals = ['Elephant', 'Giraffe', 'Zebra', 'Lion', 'Tiger', 'Monkey', 'Kangaroo', 'Penguin', 'Dolphin', 'Rabbit', 'Turtle', 'Squirrel', 'Hedgehog', 'Fox', 'Bear', 'Owl', 'Panda', 'Koala', 'Camel', 'Horse'];
  const list = ['Siberian flying squirrel', ...animals];
  const s: ScrambleMakerSettings = { ...D, pageSize: '5x8', largePrint: true, words: 16 };

  it('names only changes that were checked and fit', () => {
    const message = fitProblem(s, list)!;
    expect(message).not.toMatch(/larger page|shorten the longest/);
    const removed = /remove “Siberian flying squirrel”(?: and choose (\d+) words in each puzzle)?/i.exec(message);
    expect(removed, message).not.toBeNull();
    expect(fits({ ...s, perPage: 1, words: Number(removed![1] ?? s.words) }, animals)).toBe(true);
  });

  it('names a word that can’t be drawn as a whole character', () => {
    expect(checkScrambleWords(['🎉🎉🎉'], false).errors[0]!.message).toContain('has “🎉”');
    expect(checkWordList(['🎉🎉🎉'], { size: 15, largePrint: false, directions: ['E'] }).errors[0]!.message).toContain('has “🎉”');
  });
});

describe('word scramble preview', () => {
  it('is the PDF’s drawing, page for page', async () => {
    const s: ScrambleMakerSettings = { ...D, pageSize: '6x9', puzzles: 3, perPage: 2, words: 5, hint: 'letter' };
    const results = make(s);
    const input = { kind: 'scramble' as const, results, perPage: s.perPage, hint: s.hint, answerLines: true, largePrint: false, pageSize: s.pageSize, title: s.title, includeAnswerPage: true, credit: true };
    const doc = await createDocument({ title: 'T', author: 'A', fonts: loadFontBytes(), record: true });
    const drawn = renderPrintable(doc, input);
    const preview = scramblePages({ ...input, credit: true });
    if (!preview.ok) throw new Error(preview.error);
    const pages = [...preview.pages.puzzle, ...preview.pages.answer];
    expect(pages).toHaveLength(drawn.length);
    pages.forEach((page, i) => {
      const pdfTexts = drawn[i]!.page.elements.flatMap((e) => (e.kind === 'text' ? [e.text] : []));
      expect(page.shapes.flatMap((shape) => (shape.kind === 'text' ? [shape.text] : []))).toEqual(pdfTexts);
      expect(page.shapes).toHaveLength(drawn[i]!.page.elements.length);
    });
  });
});
