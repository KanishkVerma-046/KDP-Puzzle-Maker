import { describe, expect, it } from 'vitest';
import { elementProblems, inspectPdf, loadFontBytes, pdfProblems } from '@lib/pdf/__tests__/harness';
import { loadWordLists } from '@lib/wordlists/catalog';
import type { PuzzleItem } from '@lib/workers/protocol';
import { runJobNow } from '@lib/workers/run-now';
import { autoFit, scrambleWordsHint } from '@lib/tools/builder';
import { applyImport, planImport } from './import';
import { planJobs } from './jobs';
import { layoutBook, type BookLayout } from './layout';
import { bookLimits } from './limits';
import { bookPageSize } from './page-drawing';
import { createBookDocument, drawBook, resultsByLabel } from './render';
import { findTake, pushTake } from './replace';
import { defaultBookSpec, defaultSection, parseSpec, serializeSpec, validateBookSpec, type BookSpec, type ScrambleSectionSpec } from './spec';

const wordLists = Object.fromEntries(loadWordLists().map((list) => [list.id, list]));
const WORDS = ['ice cream', 'Siberian husky', 'tiger', 'zebra', 'otter', 'panda', 'camel', 'walrus'];

const scramble = (patch: Partial<ScrambleSectionSpec> = {}): ScrambleSectionSpec => ({ ...defaultSection('scramble', 's1'), count: 20, ...patch });
const own = (list: string[] = WORDS, patch: Partial<ScrambleSectionSpec> = {}) => scramble({ words: { source: 'custom', list }, wordsPerPuzzle: 6, ...patch });
const book = (sections: BookSpec['sections'], patch: Partial<BookSpec> = {}): BookSpec => ({ ...defaultBookSpec(), seed: 9, ...patch, sections });
const lay = (spec: BookSpec) => layoutBook(spec, { wordLists, year: 2026 });
const plan = (spec: BookSpec) => planJobs(lay(spec), { wordLists });
const make = async (spec: BookSpec) => {
  const jobs = plan(spec);
  return (await runJobNow({ jobId: 't', bookSeed: jobs.bookSeed, items: jobs.items })) as PuzzleItem[];
};
const errors = (layout: BookLayout) => layout.issues.filter((i) => i.severity === 'error');
const entries = (item: PuzzleItem) => (item.kind === 'scramble' ? item.result.entries : []);

async function draw(spec: BookSpec) {
  const layout = lay(spec);
  expect(errors(layout)).toEqual([]);
  const results = await make(spec);
  const fonts = loadFontBytes();
  const doc = await createBookDocument(layout, { fonts, creationDate: new Date('2026-01-01T00:00:00Z'), record: true });
  const drawn = drawBook(doc, layout, resultsByLabel(results), { year: 2026 });
  const inspected = await inspectPdf(await doc.save());
  expect(pdfProblems(inspected, Array(layout.pageCount).fill(bookPageSize(layout.spec)))).toEqual([]);
  for (const page of layout.pages) expect(elementProblems(drawn[page.number - 1]!.elements!, page.content, { largePrint: spec.largePrint })).toEqual([]);
  return { layout, results, pages: drawn.map((d) => d.elements!.flatMap((e) => (e.kind === 'text' ? [e.text] : []))) };
}

describe('spec', () => {
  it('reads a section with its defaults and keeps it through a settings file at version 1', () => {
    const { spec, issues } = validateBookSpec({ sections: [{ type: 'scramble' }] });
    expect(issues).toEqual([]);
    expect(spec.sections[0]).toEqual({ ...defaultSection('scramble', 's1') });
    expect(spec.sections[0]).toMatchObject({ title: 'Word Scramble', wordsPerPuzzle: 10, hint: 'none', answerLines: true });
    const saved = book([own(WORDS, { hint: 'clue', clues: ['tiger: a striped cat'] })]);
    const parsed = parseSpec(serializeSpec(saved));
    expect(parsed.ok && parsed.spec).toEqual(validateBookSpec(saved).spec);
    expect(parsed.ok && parsed.spec.specVersion).toBe(1);
  });

  it('refuses bad values by path', () => {
    const { issues } = validateBookSpec({ sections: [{ type: 'scramble', wordsPerPuzzle: 2, hint: 'all', answerLines: 1 }] });
    expect(issues.map((i) => i.path)).toEqual(['sections[0].wordsPerPuzzle', 'sections[0].hint', 'sections[0].answerLines']);
    expect(issues.map((i) => i.message).join(' ')).not.toMatch(/undefined|null/);
  });
});

describe('jobs', () => {
  it('deals the whole list, seeded by the section id, so twins differ', async () => {
    const spec = book([own(), own(WORDS, { id: 's2' })]);
    const items = await make(spec);
    expect(plan(spec).items[0]).toMatchObject({ kind: 'scramble', label: 's1-p1', options: { count: 6 } });
    const shown = items.map((i) => entries(i).map((e) => e.scrambled).join());
    expect(new Set(shown).size).toBe(40);
    // Moving a section keeps its puzzles.
    const moved = await make(book([spec.sections[1]!, spec.sections[0]!]));
    expect(moved.slice(20).map((i) => i.result)).toEqual(items.slice(0, 20).map((i) => i.result));
  });

  it('takes theme lists in turn and titles the puzzles after them', async () => {
    const spec = book([scramble({ words: { source: 'themes', themes: ['animals', 'ocean'] } })]);
    const items = await make(spec);
    for (const [i, item] of items.entries()) {
      const pool = wordLists[i % 2 ? 'ocean' : 'animals']!.words;
      for (const e of entries(item)) expect(pool).toContain(e.display);
    }
    expect(lay(spec).pages.flatMap((p) => p.slots)[1]!.title).toBe(wordLists.ocean!.title);
  });

  it('replaces one puzzle with another and leaves the rest', async () => {
    const spec = book([own()]);
    const jobs = plan(spec);
    const results = await make(spec);
    const found = await findTake(spec, jobs, 1, results[1]!, async (items) => (await runJobNow({ jobId: 'f', bookSeed: jobs.bookSeed, items })) as PuzzleItem[]);
    const next = book([pushTake(spec.sections[0]!, 2, found!.of, found!.take)]);
    const after = await make(next);
    expect(after.filter((item, i) => JSON.stringify(item.result) !== JSON.stringify(results[i]!.result)).map((i) => i.label)).toEqual(['s1-p2']);
  });
});

describe('book', () => {
  it('draws puzzles whose scrambles match the answers, in large print, with clues and title pages', async () => {
    const clues = WORDS.map((w) => `${w}: clue for ${w}`);
    const spec = book([own(WORDS, { count: 40, perPage: 4, wordsPerPuzzle: 4, hint: 'clue', clues }), own(WORDS, { id: 's2', count: 12, hint: 'letter', answerLines: false })], { largePrint: true, dividerPages: true });
    const { layout, results, pages } = await draw(spec);
    const puzzleText = pages.filter((_, i) => layout.pages[i]!.kind === 'puzzles').flat();
    const answerText = pages.filter((_, i) => layout.pages[i]!.kind === 'solutions').flat();
    for (const item of results) {
      for (const e of entries(item)) {
        expect(puzzleText).toContain([...e.scrambled].join(' '));
        expect(answerText.filter((t) => t.endsWith(e.display.toUpperCase())).length).toBeGreaterThan(0);
      }
    }
    expect(puzzleText.join(' ')).toContain('clue for');
    expect(puzzleText).toContain('Starts with I');
    expect(pages.flat()).toContain('How to Play Word Scramble');
  });

  it('never prints a large-print answer word under 16 pt, compact answers included', async () => {
    const long = ['international space station', 'Wolfgang Amadeus Mozart', 'supercalifragilistic', 'Massachusetts Institute', 'the great barrier reef', 'electroencephalography', 'counterrevolutionaries', 'uncharacteristically', 'Floccinaucinihilipilification'];
    const spec = book([own(long, { wordsPerPuzzle: 9 })], { trim: '8.5x11', largePrint: true });
    expect(spec.largePrintAnswers).toBe('compact');
    // Four a page would need smaller words: it is refused, and auto-fit takes the count down.
    expect(errors(lay(spec))).toMatchObject([{ code: 'solutions-dont-fit' }]);
    const fitted = autoFit(spec, bookLimits(lay(spec), { wordLists })).spec;
    expect(fitted.solutions.perPage).toBeLessThan(spec.solutions.perPage);
    // draw() holds every text of every page to the large-print minimum.
    await draw(fitted);
  }, 20_000);

  it('keeps a hint with its own word when there are no answer lines', async () => {
    const long = ['Siberian husky', 'golden retriever', 'Bernese mountain dog', 'Cavalier spaniel', 'Irish wolfhound', 'border collie'];
    const { layout, results } = await draw(book([own(long, { wordsPerPuzzle: 6, perPage: 4, hint: 'letter', answerLines: false, count: 40 })]));
    const doc = await createBookDocument(layout, { fonts: loadFontBytes(), record: true });
    const page = layout.pages.find((p) => p.kind === 'puzzles')!;
    const drawn = drawBook(doc, layout, resultsByLabel(results), { year: 2026 })[page.number - 1]!.elements!;
    const texts = drawn.flatMap((e) => (e.kind === 'text' ? [e] : []));
    // The first puzzle's first column: its letters, its hint, then the next word's letters.
    const [first, hint, next] = [texts.findIndex((t) => t.text === '1.'), texts.findIndex((t) => t.text.startsWith('Starts with')), texts.findIndex((t) => t.text === '2.')].map((i) => texts[i]!.bbox.y);
    expect(first! - hint!).toBeGreaterThan(0);
    expect(first! - hint!).toBeLessThan(hint! - next!);
  }, 20_000);

  it('refuses words it can’t use, at the field, and offers only settings that fit', () => {
    const bad = lay(book([own(['aaaa', 'tiger', 'zebra'], { wordsPerPuzzle: 3 })]));
    expect(errors(bad)).toMatchObject([{ code: 'word-list-invalid', path: 'sections[0].words.list' }]);
    expect(errors(bad)[0]!.message).toContain('letters are all the same');
    expect(errors(lay(book([own(WORDS, { wordsPerPuzzle: 20 })])))).toMatchObject([{ code: 'word-list-too-short', path: 'sections[0].wordsPerPuzzle' }]);
    const clueless = lay(book([scramble({ hint: 'clue' })]));
    expect(errors(clueless)).toMatchObject([{ code: 'clue-invalid', path: 'sections[0].hint' }]);
    const missing = book([own(WORDS, { hint: 'clue', clues: ['tiger: striped'] })]);
    expect(errors(lay(missing))).toMatchObject([{ code: 'clue-missing', path: 'sections[0].clues' }]);
    expect(plan(missing).ok).toBe(true);

    const long = Array.from({ length: 30 }, (_, i) => `abcdefghij ${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}xyz`);
    const tight = book([own(long, { wordsPerPuzzle: 30, perPage: 4 })], { trim: '5x8' });
    const issue = errors(lay(tight)).find((i) => i.code === 'puzzles-dont-fit');
    expect(issue).toMatchObject({ code: 'puzzles-dont-fit', section: 0 });
    expect(issue!.message).not.toMatch(/undefined|null/);
    const limit = bookLimits(lay(tight), { wordLists }).sections[0]!;
    expect(errors(lay(book([{ ...(tight.sections[0] as ScrambleSectionSpec), perPage: 1, wordsPerPuzzle: limit.maxWords ?? 3 }], { trim: '5x8' }))).filter((i) => i.code !== 'page-count-too-low')).toEqual([]);
  });

  it('notes words that come again, and alike puzzles only where they are likely', () => {
    const note = (spec: BookSpec) => lay(spec).issues.find((i) => i.code === 'words-repeat')?.message;
    expect(note(book([own(WORDS, { count: 1 })]))).toBeUndefined();
    expect(note(book([own(WORDS, { count: 3 })]))).toMatch(/8 words.*18 places/);
    expect(note(book([own(WORDS, { count: 3 })]))).not.toContain('alike');
    expect(note(book([own(['cat', 'dog', 'owl'], { count: 200, wordsPerPuzzle: 3 })]))).toContain('alike');
  });
});

describe('messages', () => {
  it('says when the list, not the page, sets the most words', () => {
    const section = own(WORDS, { wordsPerPuzzle: 6 });
    expect(scrambleWordsHint(section, 8, 'a 6 × 9 in book')).toBe('Up to 8: your list has 8 words.');
    expect(scrambleWordsHint(section, 7, 'a 6 × 9 in book')).toBe('Up to 7 fit a 6 × 9 in book at 1 a page.');
    expect(scrambleWordsHint(section, null, 'a 6 × 9 in book')).toBe('These words don’t fit a 6 × 9 in book at 1 a page.');
    expect(scrambleWordsHint(section, 30, 'a 6 × 9 in book')).toBeUndefined();
  });

  it('gives advice for a short list that works in one step', () => {
    const message = (perPuzzle: number) => errors(lay(book([own(['tiger', 'zebra'], { wordsPerPuzzle: perPuzzle })])))[0]!.message;
    expect(message(30)).toContain('Add words until the list has 30, or until it has at least 3 and then choose that many or fewer words per puzzle.');
    expect(message(3)).toContain('Add words until the list has 3.');
  });
});

describe('import', () => {
  it('puts a list and its clues into a scramble section, new or old', () => {
    const spec = book([own()]);
    const added = planImport(spec, 'word,clue\nmoose,has antlers', { layout: 'clues', target: 's1', mode: 'add', puzzles: 4 });
    if (!added.ok) throw new Error(added.message);
    expect(applyImport(spec, added).sections[0]).toMatchObject({ type: 'scramble', hint: 'clue', clues: ['moose: has antlers'] });
    const fresh = planImport(spec, 'theme,word\nZoo,lion\nZoo,tiger\nZoo,bbbb\nZoo,camel', { layout: 'themes', target: 'new-scramble', mode: 'add', puzzles: 4 });
    if (!fresh.ok) throw new Error(fresh.message);
    expect(applyImport(spec, fresh).sections[1]).toMatchObject({ type: 'scramble', title: 'Zoo', wordsPerPuzzle: 3, words: { source: 'custom', list: ['lion', 'tiger', 'camel'] } });
    expect(fresh.skipped[0]!.reason).toContain('all the same');
  });
});
