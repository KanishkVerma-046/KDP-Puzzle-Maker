import { beforeAll, describe, expect, it } from 'vitest';
import { loadFontBytes } from '@lib/pdf/__tests__/harness';
import { loadWordLists } from '@lib/wordlists/catalog';
import type { PuzzleItem } from '@lib/workers/protocol';
import { runJobNow } from '@lib/workers/run-now';
import { howToPlayCopy } from './examples';
import { planImport } from './import';
import { planJobs } from './jobs';
import { layoutBook } from './layout';
import { bookLimits } from './limits';
import { bookPageList } from './page-drawing';
import { renderBook, resultsByLabel } from './render';
import { defaultBookSpec, defaultSection, validateBookSpec, type BookSpec, type WordSearchSectionSpec } from './spec';

const wordLists = Object.fromEntries(loadWordLists().map((list) => [list.id, list]));
const words = ['Tiger', 'Zebra', 'Camel', 'Otter', 'Giraffe', 'Panda', 'Ice Cream', 'Walrus', 'Monkey', 'Parrot'];
const clueLines = words.map((w, i) => `${w}: Riddle number ${i + 1} about a creature or treat`);
const section = (patch: Partial<WordSearchSectionSpec> = {}): WordSearchSectionSpec => ({
  ...defaultSection('wordsearch', 's1'),
  count: 24,
  gridSize: 12,
  wordsPerPuzzle: 8,
  words: { source: 'custom', list: words },
  ...patch,
});
const book = (patch: Partial<WordSearchSectionSpec> = {}, rest: Partial<BookSpec> = {}): BookSpec => ({ ...defaultBookSpec(), trim: '8.5x11', sections: [section(patch)], ...rest });
const errors = (spec: BookSpec) => layoutBook(spec, { wordLists }).issues.filter((i) => i.severity === 'error');
const jobs = (spec: BookSpec) => planJobs(layoutBook(spec, { wordLists }), { wordLists });

describe('clue mode in a book', () => {
  it('is off unless the section has clues, and keeps the spec version', () => {
    expect('clues' in validateBookSpec(book()).spec.sections[0]!).toBe(false);
    expect(validateBookSpec(book({ clues: [] })).spec.sections[0]).toMatchObject({ clues: [] });
    expect(validateBookSpec(book({ clues: [' Tiger: cat ', ''] })).spec.sections[0]).toMatchObject({ clues: ['Tiger: cat'] });
    const bad = validateBookSpec(book({ clues: 'x' as never }));
    expect(bad.issues[0]!.path).toBe('sections[0].clues');
    expect(bad.spec.specVersion).toBe(defaultBookSpec().specVersion);
  });

  it('never changes the puzzles: the same worker items with and without clues', () => {
    expect(jobs(book({ clues: clueLines })).items).toEqual(jobs(book()).items);
    expect(jobs(book({ clues: [] })).ok).toBe(true);
  });

  it('lists the words without a clue, and blocks the PDF', () => {
    const issues = errors(book({ clues: clueLines.slice(0, 8) }));
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ code: 'clue-missing', path: 'sections[0].clues' });
    expect(issues[0]!.message).toContain('“Monkey” and “Parrot”');
    expect(errors(book({ clues: [...clueLines, 'no separator here'] }))[0]).toMatchObject({ code: 'clue-invalid' });
    expect(errors(book({ clues: [...clueLines.slice(1), 'Tiger: 日本'] }))[0]!.message).toContain('“日”');
  });

  it('says theme lists have no clues, without blocking', () => {
    const spec = book({ words: { source: 'themes', themes: ['animals'] }, clues: [] });
    expect(errors(spec)).toEqual([]);
    expect(layoutBook(spec, { wordLists }).issues.find((i) => i.code === 'clues-ignored')!.message).toContain('theme lists have no clues');
  });

  it('keeps limits (auto-fit) as without clues, and refuses what does not fit with a change to make', () => {
    const long = words.map((w) => `${w}: ${'a very long clue '.repeat(8)}`);
    const spec = book({ clues: long, perPage: 4 }, { trim: '6x9', largePrint: true });
    expect(bookLimits(layoutBook(spec, { wordLists }), { wordLists })).toEqual(bookLimits(layoutBook({ ...spec, sections: [section({ perPage: 4 })] }, { wordLists }), { wordLists }));
    const issues = errors(spec);
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.map((i) => i.message).join(' ')).toMatch(/shorter|shorten/i);
  });

  it('says what to change when nothing fits, without pointing at counts that don’t exist', () => {
    const long = words.map((w) => `${w}: ${'a very long clue '.repeat(8)}`);
    const messages = errors(book({ clues: long }, { trim: '6x9', largePrint: true, solutions: { include: true, perPage: 1 } })).map((i) => i.message);
    expect(messages).toHaveLength(2);
    for (const message of messages) expect(message).toMatch(/Shorten the clues/);
    expect(messages.join(' ')).not.toMatch(/fewer solutions/i);
  });

  it('has its own how-to-play wording, only in clue books', () => {
    const plain = howToPlayCopy('wordsearch');
    expect(howToPlayCopy('wordsearch', [9], true, 'none')).toEqual(plain);
    expect(howToPlayCopy('wordsearch', [9], true, 'all').paragraphs[0]).toContain('clue');
    expect(howToPlayCopy('wordsearch', [9], true, 'some').paragraphs[0]).toContain('clue');
  });
});

describe('a clue book’s pages', () => {
  let fonts: ReturnType<typeof loadFontBytes>;
  beforeAll(() => {
    fonts = loadFontBytes();
  });

  it.each([
    ['standard', false, '8.5x11', 4],
    ['large print, small trim', true, '6x9', 1],
  ])('print clues on puzzle pages and word with clue on solutions (%s)', async (_, largePrint, trim, perPage) => {
    const spec = book(
      { clues: clueLines, ...(largePrint && { gridSize: 10, wordsPerPuzzle: 6 }) },
      { trim, largePrint, largePrintAnswers: 'compact', solutions: { include: true, perPage } },
    );
    expect(errors(spec)).toEqual([]);
    const layout = layoutBook(spec, { wordLists });
    const plan = planJobs(layout, { wordLists });
    const items = (await runJobNow({ jobId: 'k', bookSeed: plan.bookSeed, items: plan.items })) as PuzzleItem[];
    const results = resultsByLabel(items);
    const texts = (kind: 'puzzles' | 'solutions') =>
      layout.pages
        .filter((p) => p.kind === kind)
        .map((page) => {
          const { list } = bookPageList(layout, page, { year: 2026, puzzle: (s) => items[s.index] });
          return list.ops.flatMap((e) => (e.op === 'text' && e.text.length > 1 ? [e.text] : [])).join(' ');
        })
        .join(' ');
    const puzzles = texts('puzzles');
    const answers = texts('solutions');
    for (const item of items) {
      if (item.kind !== 'wordsearch') throw new Error('unreachable');
      for (const { display } of item.result.placements) {
        const n = words.indexOf(display) + 1;
        expect(puzzles.replace(/\s+/g, ' ')).toContain(`Riddle number ${n}`);
        expect(answers).toContain(display);
      }
    }
    for (const word of words) expect(puzzles).not.toContain(word);
    expect((await renderBook(layout, results, { fonts, creationDate: new Date('2026-01-01') })).length).toBeGreaterThan(1000);
  }, 60_000);
});

describe('importing clues', () => {
  const spec = (patch: Partial<WordSearchSectionSpec> = {}) => book({ words: { source: 'custom', list: ['Tiger'] }, ...patch });
  const options = (layout: 'clues' | 'themes', mode: 'add' | 'replace' = 'replace') => ({ layout, target: 's1', mode, puzzles: 2 });

  it('takes word and clue columns, with a row error for each problem', () => {
    const csv = 'word,clue\nZebra,"Stripes, and hooves"\nCamel,\n,A lost clue\nOtter,Swims,extra\nPanda,' + 'x'.repeat(151) + '\nWalrus,Tusks';
    const plan = planImport(spec(), csv, options('clues'));
    if (!plan.ok) throw new Error(plan.message);
    expect(plan.changes[0]!.after).toMatchObject({ words: { list: ['Zebra', 'Walrus'] }, clues: ['Zebra: Stripes, and hooves', 'Walrus: Tusks'] });
    expect(plan.skipped.map((s) => s.row)).toEqual([3, 4, 5, 6]);
    expect(plan.skipped.map((s) => s.reason).join(' ')).toMatch(/no clue.*no word.*quotes.*151/);
  });

  it('adds clues to words the section already has', () => {
    const plan = planImport(spec(), 'word,clue\ntiger,Stripes', options('clues', 'add'));
    if (!plan.ok) throw new Error(plan.message);
    expect(plan.changes[0]!.after).toMatchObject({ words: { list: ['Tiger'] }, clues: ['Tiger: Stripes'] });
    expect(plan.words).toBe(1);
  });

  it('takes theme, word and clue columns into new sections', () => {
    const csv = 'theme,word,clue\n' + words.map((w, i) => `Zoo,${w},Riddle ${i}`).join('\n') + '\nZoo,Lion,';
    const plan = planImport(spec({ clues: ['Tiger: x'] }), csv, options('themes'));
    if (!plan.ok) throw new Error(plan.message);
    const added = plan.changes[0]!.after as WordSearchSectionSpec;
    expect(added.clues).toHaveLength(10);
    expect(added.clues![0]).toBe('Tiger: Riddle 0');
    expect(plan.skipped).toHaveLength(1);
  });

  it('gives a plain themed import no clues, whatever the model section has', () => {
    const plan = planImport(spec({ clues: ['Tiger: x'] }), 'theme,word\n' + words.map((w) => `Zoo,${w}`).join('\n'), options('themes'));
    if (!plan.ok) throw new Error(plan.message);
    expect('clues' in plan.changes[0]!.after).toBe(false);
  });
});
