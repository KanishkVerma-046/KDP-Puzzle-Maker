import { describe, expect, it } from 'vitest';
import { elementProblems, inspectPdf, loadFontBytes, pdfProblems } from '@lib/pdf/__tests__/harness';
import { autoFit } from '@lib/tools/builder';
import type { PuzzleItem } from '@lib/workers/protocol';
import { runJobNow } from '@lib/workers/run-now';
import { crosswordKey } from './crossword';
import { planJobs } from './jobs';
import { layoutBook, type BookLayout } from './layout';
import { bookLimits } from './limits';
import { bookPageSize } from './page-drawing';
import { createBookDocument, drawBook, resultsByLabel } from './render';
import { findTake, pushTake } from './replace';
import { defaultBookSpec, defaultSection, parseSpec, serializeSpec, validateBookSpec, type BookSpec, type CrosswordSectionSpec } from './spec';

const crossword = (patch: Partial<CrosswordSectionSpec> = {}): CrosswordSectionSpec => ({ ...defaultSection('crossword', 's1'), count: 4, wordsPerPuzzle: 6, ...patch });
const book = (sections: BookSpec['sections'], patch: Partial<BookSpec> = {}): BookSpec => ({ ...defaultBookSpec(), seed: 9, ...patch, sections });
const errors = (layout: BookLayout) => layout.issues.filter((i) => i.severity === 'error');

/** The book laid out with its crosswords made, as the builder and the export do. */
async function made(spec: BookSpec) {
  const jobs = planJobs(layoutBook(spec));
  const items = jobs.ok ? ((await runJobNow({ jobId: 't', bookSeed: jobs.bookSeed, items: jobs.items })) as PuzzleItem[]) : [];
  const found = new Map(items.flatMap((item, i) => (item.kind === 'crossword' ? [[crosswordKey(jobs.bookSeed, jobs.items[i]!), item.result] as const] : [])));
  return { jobs, items, layout: layoutBook(spec, { year: 2026, crosswords: (key) => found.get(key) }) };
}
async function fitted(spec: BookSpec) {
  const { layout } = await made(spec);
  return autoFit(spec, bookLimits(layout)).spec;
}

describe('spec', () => {
  it('reads a section with its defaults and keeps it through a settings file at version 1', () => {
    const { spec, issues } = validateBookSpec({ sections: [{ type: 'crossword' }] });
    expect(issues).toEqual([]);
    expect(spec.sections[0]).toEqual(defaultSection('crossword', 's1'));
    const section = crossword({ leftOut: ['ZZZ'] });
    const parsed = parseSpec(serializeSpec(book([section])));
    expect(parsed.ok && parsed.spec.sections[0]).toEqual(section);
    expect(parsed.ok && parsed.spec.specVersion).toBe(1);
  });

  it('refuses bad entries at the entries field and makes nothing', () => {
    const layout = layoutBook(book([crossword({ entries: ['Trowel, a tool', 'Rake'] })]));
    const issue = errors(layout).find((i) => i.path === 'sections[0].entries')!;
    expect(issue.message).toContain('clue');
    expect(planJobs(layout).ok).toBe(false);
  });
});

describe('words', () => {
  it('uses every word once before any comes again', async () => {
    const { items } = await made(book([crossword({ count: 2 })]));
    const words = items.flatMap((i) => (i.kind === 'crossword' ? [...i.result.entries, ...i.result.unplaced].map((e) => e.word) : []));
    expect(new Set(words).size).toBe(12);
  });

  it('names words with no crossing and waits for the seller to leave them out', async () => {
    const entries = ['Rake, a tool', 'Area, a space', 'Ear, you hear with it', 'Zzz, sleep'];
    const spec = book([crossword({ count: 1, entries })]);
    const issue = errors((await made(spec)).layout).find((i) => i.code === 'crossword-unplaced')!;
    expect(issue).toMatchObject({ path: 'sections[0].entries', words: ['ZZZ'] });
    expect(issue.message).toContain('“Zzz”');
    const accepted = (await made(book([crossword({ count: 1, entries, leftOut: ['ZZZ'] })]))).layout;
    expect(errors(accepted).filter((i) => i.code !== 'page-count-too-low')).toEqual([]);
    expect(accepted.issues.find((i) => i.code === 'crossword-left-out')!.message).toContain('“Zzz”');
  });
});

describe('book', () => {
  it('draws each puzzle’s clues, numbers and answers, in large print with title pages', async () => {
    const spec = await fitted(book([crossword({ count: 24 })], { largePrint: true, dividerPages: true }));
    const { items, layout } = await made(spec);
    expect(errors(layout)).toEqual([]);
    const doc = await createBookDocument(layout, { fonts: loadFontBytes(), creationDate: new Date('2026-01-01T00:00:00Z'), record: true });
    const drawn = drawBook(doc, layout, resultsByLabel(items), { year: 2026 });
    expect(pdfProblems(await inspectPdf(await doc.save()), Array(layout.pageCount).fill(bookPageSize(layout.spec)))).toEqual([]);
    const answers = layout.pages.filter((p) => p.kind === 'solutions').flatMap((p) => drawn[p.number - 1]!.elements!.flatMap((e) => (e.kind === 'text' && e.role === 'answer' ? [e.text] : [])));
    const letters = items.flatMap((i) => (i.kind === 'crossword' ? [...i.result.rows.join('').replaceAll('.', '')] : []));
    expect(answers.sort().join('')).toBe(letters.sort().join(''));
    for (const page of layout.pages) {
      const elements = drawn[page.number - 1]!.elements!.filter((e) => !(page.kind === 'solutions' && e.role === 'answer'));
      expect(elementProblems(elements, page.content, { largePrint: true })).toEqual([]);
    }
  }, 20_000);

  it('offers only counts per page that export', async () => {
    for (const trim of ['8.5x11', '6x9']) {
      for (const largePrint of [false, true]) {
        const start = await fitted(book([crossword()], { trim, largePrint }));
        for (const perPage of bookLimits((await made(start)).layout).sections[0]!.perPage) {
          const chosen = await fitted({ ...start, sections: [{ ...(start.sections[0] as CrosswordSectionSpec), perPage }] });
          expect((chosen.sections[0] as CrosswordSectionSpec).perPage).toBe(perPage);
          expect(errors((await made(chosen)).layout).filter((i) => i.code !== 'page-count-too-low'), `${trim} ${largePrint} ${perPage}`).toEqual([]);
        }
      }
    }
  }, 30_000);

  it('replaces one puzzle and leaves the rest', async () => {
    const spec = book([crossword()]);
    const { jobs, items } = await made(spec);
    const found = await findTake(spec, jobs, 1, items[1]!, async (next) => (await runJobNow({ jobId: 'f', bookSeed: jobs.bookSeed, items: next })) as PuzzleItem[]);
    const after = await made(book([pushTake(spec.sections[0]!, 2, found!.of, found!.take)]));
    expect(after.items.filter((item, i) => JSON.stringify(item.result) !== JSON.stringify(items[i]!.result)).map((i) => i.label)).toEqual(['s1-p2']);
  });
});

describe('refusals', () => {
  const long = 'A long clue that goes on about the thing for a good while, with many more words than any puzzle needs.';
  const entries = defaultSection('crossword').entries.map((line) => `${line.split(',')[0]}, ${long.slice(0, 100)}`);

  it('names only page changes that work, never null or undefined', async () => {
    const spec = book([crossword({ count: 2, wordsPerPuzzle: 12, perPage: 4, entries })]);
    const issue = errors((await made(spec)).layout).find((i) => i.code === 'puzzles-dont-fit')!;
    expect(issue.message).not.toMatch(/null|undefined/);
    expect(issue.message).toContain('1 puzzle per page');
    const after = book([{ ...(spec.sections[0] as CrosswordSectionSpec), perPage: 1 }]);
    expect(errors((await made(after)).layout).filter((i) => i.code === 'puzzles-dont-fit')).toEqual([]);
  });

  it('refuses through the export too', async () => {
    const { exportBookBytes } = await import('@lib/workers/book-export');
    const spec = book([crossword({ count: 24, perPage: 4, wordsPerPuzzle: 12, entries })]);
    await expect(exportBookBytes({ spec, wordLists: {} }, { loadFonts: async () => loadFontBytes() })).rejects.toMatchObject({ code: 'blocked' });
  });
});
