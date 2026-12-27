import { beforeAll, describe, expect, it } from 'vitest';
import { loadFontBytes } from '@lib/pdf/__tests__/harness';
import { messageCells } from '@lib/puzzles/wordsearch/message';
import { verifyWordSearch } from '@lib/puzzles/wordsearch/verify';
import { loadWordLists } from '@lib/wordlists/catalog';
import { runJobNow } from '@lib/workers/run-now';
import type { PuzzleItem } from '@lib/workers/protocol';
import { planImport } from './import';
import { planJobs } from './jobs';
import { layoutBook } from './layout';
import { bookLimits } from './limits';
import { renderBook, resultsByLabel } from './render';
import { messageRoom } from './sections';
import { defaultBookSpec, defaultSection, validateBookSpec, type BookSpec, type WordSearchSectionSpec } from './spec';

const wordLists = Object.fromEntries(loadWordLists().map((list) => [list.id, list]));
const section = (patch: Partial<WordSearchSectionSpec> = {}): WordSearchSectionSpec => ({ ...defaultSection('wordsearch', 's1'), count: 24, ...patch });
const book = (patch: Partial<WordSearchSectionSpec> = {}, rest: Partial<BookSpec> = {}): BookSpec => ({ ...defaultBookSpec(), trim: '8.5x11', sections: [section(patch)], ...rest });
const messages = ['Well done, you found them all!', 'Keep going'];

describe('hidden messages in a book', () => {
  it('are absent unless given, so older files and books are unchanged', () => {
    expect('messages' in validateBookSpec(book()).spec.sections[0]!).toBe(false);
    expect('messages' in validateBookSpec(book({ messages: ['  ', ''] })).spec.sections[0]!).toBe(false);
    expect(validateBookSpec(book({ messages: [' Hi there '] })).spec.sections[0]).toMatchObject({ messages: ['Hi there'] });
    expect(validateBookSpec(book({ messages: ['x'.repeat(101)] })).issues[0]!.path).toBe('sections[0].messages');
    const items = planJobs(layoutBook(book(), { wordLists }), { wordLists }).items;
    expect(items.some((i) => 'message' in i.options)).toBe(false);
  });

  it('takes the messages in turn, and places the same words either way', () => {
    const plan = planJobs(layoutBook(book({ messages }), { wordLists }), { wordLists });
    expect(plan.items.map((i) => i.kind === 'wordsearch' && i.options.message)).toEqual(Array.from({ length: 24 }, (_, i) => messages[i % 2]));
  });

  it('names a message the grid can’t promise room for, or can’t spell', () => {
    const tight = { gridSize: 11, wordsPerPuzzle: 10 };
    const room = messageRoom(section(tight), wordLists)!;
    expect(room).toBeLessThan(100);
    expect(room).toBeGreaterThan(0);
    const fits = layoutBook(book({ ...tight, messages: ['a'.repeat(room)] }), { wordLists });
    expect(fits.issues.filter((i) => i.severity === 'error')).toEqual([]);
    const over = layoutBook(book({ ...tight, messages: ['Hi', 'a'.repeat(room + 1)] }), { wordLists });
    expect(over.issues[0]).toMatchObject({ code: 'message-too-long', path: 'sections[0].messages' });
    expect(over.issues[0]!.message).toContain(`hidden message 2 has ${room + 1} letters`);
    expect(over.issues[0]!.message).toContain(`promise ${room}`);
    expect(layoutBook(book({ messages: ['Room 101'] }), { wordLists }).issues[0]).toMatchObject({ code: 'message-invalid', path: 'sections[0].messages' });
    expect(planJobs(layoutBook(book({ messages: ['Room 101'] }), { wordLists }), { wordLists }).ok).toBe(false);
  });

  it('never changes the limits (auto-fit) for a message', () => {
    for (const trim of ['5x8', '6x9', '8.5x11']) {
      const plain = book({}, { trim, largePrint: true });
      const hidden = book({ messages: ['a'.repeat(60)] }, { trim, largePrint: true });
      expect(bookLimits(layoutBook(hidden, { wordLists }), { wordLists })).toEqual(bookLimits(layoutBook(plain, { wordLists }), { wordLists }));
    }
  });

  it('keeps messages out of imported new sections', () => {
    const result = planImport(book({ messages }), 'theme,word\nZoo,lion\nZoo,tiger\nZoo,zebra\nZoo,camel\nZoo,otter', { layout: 'themes', target: 'new', mode: 'add', puzzles: 2 });
    if (!result.ok) throw new Error(result.message);
    expect(JSON.stringify(result).match(/"messages"/g)?.length ?? 0).toBeLessThanOrEqual(1);
    const added = JSON.stringify(result).slice(JSON.stringify(result).indexOf('"Zoo"'));
    expect(added).not.toContain('Keep going');
  });

  let fonts: ReturnType<typeof loadFontBytes>;
  beforeAll(() => {
    fonts = loadFontBytes();
  });

  it('makes puzzles that spell each message and draws the book', async () => {
    for (const largePrint of [false, true]) {
      const spec = book({ messages, ...(largePrint && { gridSize: 13, wordsPerPuzzle: 12 }) }, { largePrint, solutions: { include: true, perPage: 1 } });
      const layout = layoutBook(spec, { wordLists });
      expect(layout.issues.filter((i) => i.severity === 'error')).toEqual([]);
      const plan = planJobs(layout, { wordLists });
      const events = (await runJobNow({ jobId: 'm', bookSeed: plan.bookSeed, items: plan.items })) as PuzzleItem[];
      for (const [k, item] of events.entries()) {
        if (item.kind !== 'wordsearch') throw new Error('unreachable');
        const spelled = messageCells(item.result).map((c) => item.result.grid[c.row]![c.col]).join('');
        expect(spelled).toBe(k % 2 === 0 ? 'WELLDONEYOUFOUNDTHEMALL' : 'KEEPGOING');
        expect(verifyWordSearch(item.result).ok).toBe(true);
      }
      expect((await renderBook(layout, resultsByLabel(events), { fonts, creationDate: new Date('2026-01-01') })).length).toBeGreaterThan(1000);
    }
  }, 60_000);
});

describe('blocklist and clashes in a book', () => {
  const custom = (list: string[], messages: string[]) =>
    book({ words: { source: 'custom', list }, wordsPerPuzzle: list.length, count: 30, messages }, { frontMatter: { title: false, copyright: false, howTo: false } as never });

  it('refuses a message that spells a blocked word across its words', () => {
    const issues = layoutBook(book({ messages: ['Hello', 'As said'] }), { wordLists }).issues;
    expect(issues[0]).toMatchObject({ code: 'message-invalid', severity: 'error', path: 'sections[0].messages' });
    expect(issues[0]!.message).toContain('hidden message 2: it can’t be used: the letters “ASS” in “AS SAID”');
  });

  it.each([
    [['pots', 'star', 'moon', 'planet', 'comet', 'rocket', 'orbit', 'venus'], 'Rats and more rats and rats again', /“pots”|“star”/],
    [['star', 'moon', 'planet', 'comet', 'rocket', 'orbit', 'venus', 'mars'], 'Reach for the star', /“star”/],
  ])('notes the clash before export and makes every puzzle', async (list, message, named) => {
    const layout = layoutBook(custom(list, [message]), { wordLists });
    expect(layout.issues.filter((i) => i.severity === 'error')).toEqual([]);
    const note = layout.issues.find((i) => i.code === 'message-clash')!;
    expect(note).toMatchObject({ severity: 'note', path: 'sections[0].messages' });
    expect(note.message).toMatch(named);
    const plan = planJobs(layout, { wordLists });
    const items = (await runJobNow({ jobId: 'c', bookSeed: plan.bookSeed, items: plan.items })) as PuzzleItem[];
    expect(items).toHaveLength(30);
  }, 30_000);
});
