import { describe, expect, it } from 'vitest';
import { createDocument, renderPrintable } from '@lib/pdf';
import { generateFillin, FILLIN_SIZES } from '@lib/puzzles';
import { loadFontBytes } from '@lib/pdf/__tests__/harness';
import { PAPERBACK_TRIMS } from '@lib/kdp';
import {
  fillinJobItems,
  fillinSearch,
  fitProblem,
  fits,
  FILLIN_DEFAULTS as D,
  parseFillinSearch,
  sizeOptions,
  pdfFileName,
  PER_PAGE_COUNTS,
  spaceList,
  titleProblem,
  type FillinMakerSettings,
} from './fillin';
import { fillinPages } from './fillin-page';

describe('number fill-in settings', () => {
  it('round-trips through the URL, without the title', () => {
    const s: FillinMakerSettings = { ...D, size: 9, puzzles: 12, perPage: 4, answerPage: false, largePrint: true, pageSize: '6x9', credit: true, seed: 7, title: 'Secret' };
    const search = fillinSearch(s);
    expect(search).not.toContain('Secret');
    expect(parseFillinSearch(search)).toEqual({ ...s, title: D.title });
    expect(fillinSearch(D)).toBe('?seed=2026');
  });

  it('ignores values it can’t use', () => {
    expect(parseFillinSearch('?size=10&puzzles=51&per=3&page=nope&seed=x&lp=maybe')).toEqual(D);
  });

  it('seeds each puzzle by its place, so more puzzles keep the earlier ones', () => {
    expect(fillinJobItems({ size: 9, puzzles: 2 })).toEqual([
      { kind: 'fillin', label: 'p1', options: { size: 9 } },
      { kind: 'fillin', label: 'p2', options: { size: 9 } },
    ]);
  });

  it('names the file after the title', () => {
    expect(pdfFileName('')).toBe('number-fill-in.pdf');
    expect(pdfFileName('Number fill-in')).toBe('number-fill-in.pdf');
    expect(pdfFileName('Summer')).toBe('summer-number-fill-in.pdf');
  });
});

describe('number fill-in fit refusals', () => {
  it('says nothing when the page holds the puzzles', () => {
    expect(fitProblem(D)).toBeNull();
    expect(titleProblem(D)).toBeNull();
  });

  it('names only changes that fit', () => {
    expect(fitProblem({ ...D, perPage: 6 })).toBe('These puzzles don’t fit the page. Choose 2 puzzles per page or the 9\u00a0×\u00a09 grid.');
    expect(fits({ ...D, perPage: 2 }) && fits({ ...D, perPage: 6, size: 9 })).toBe(true);
    expect(fitProblem({ ...D, size: 17, largePrint: true })).toBe('These puzzles don’t fit the page. Choose the 13\u00a0×\u00a013 grid or large print off.');
  });

  it('greys out a grid that no page size can hold, unless it is the chosen one', () => {
    const disabled = (s: FillinMakerSettings) => sizeOptions(s).filter((o) => o.disabled).map((o) => o.value);
    expect(disabled(D)).toEqual([]);
    expect(disabled({ ...D, largePrint: true })).toEqual(['17']);
    expect(disabled({ ...D, largePrint: true, size: 17 })).toEqual([]);
  });

  it('blames a title that is all that is wrong', () => {
    const s = { ...D, title: 'W'.repeat(60), pageSize: '5x8' };
    expect(titleProblem(s)).toContain('too long');
  });

  // Every refused choice of the settings, with each named change applied.
  it('always ends in a page that fits, on every page size', () => {
    const refused: string[] = [];
    for (const pageSize of ['a4', ...PAPERBACK_TRIMS.trims.map((t) => t.id)]) {
      for (const size of FILLIN_SIZES) {
        for (const perPage of [PER_PAGE_COUNTS[1], PER_PAGE_COUNTS[3]]) {
          for (const largePrint of [false, true]) {
            const s = { ...D, pageSize, size, perPage, largePrint };
            const problem = fitProblem(s);
            if (problem === null) continue;
            expect(problem, JSON.stringify(s)).toMatch(/Choose /);
            expect(problem).not.toMatch(/null|undefined/);
            const after = problem.replace(/^.*?Choose /, '');
            const grid = /the (\d+)\u00a0×/.exec(after);
            // Alternatives (“or”) are each enough; a list with “and”/“then” is applied together.
            const all: Partial<FillinMakerSettings> = {
              ...(/Letter page/.test(after) && { pageSize: 'letter' }),
              ...(/large print off/.test(after) && { largePrint: false }),
              ...(grid && { size: Number(grid[1]) as FillinMakerSettings['size'] }),
              ...(/(\d) puzzles? per page/.test(after) && { perPage: Number(/(\d) puzzles? per page/.exec(after)![1]) as FillinMakerSettings['perPage'] }),
            };
            const each = / or /.test(after) ? Object.entries(all).map(([k, v]) => ({ [k]: v })) : [all];
            for (const patch of each) if (!fits({ ...s, ...patch })) refused.push(`${JSON.stringify(s)}: ${problem}`);
          }
        }
      }
    }
    expect(refused).toEqual([]);
  }, 20_000);
});

describe('number fill-in preview', () => {
  it('is the PDF’s own drawing, puzzle pages then answer pages', async () => {
    const results = [generateFillin({ size: 9, seed: 1 }), generateFillin({ size: 9, seed: 2 }), generateFillin({ size: 9, seed: 3 })];
    const made = fillinPages({ results, perPage: 2, largePrint: false, pageSize: '6x9', credit: null, title: 'Number fill-in' });
    if (!made.ok) throw new Error(made.error);
    const doc = await createDocument({ title: 'T', author: 'A', fonts: loadFontBytes(), record: true });
    const pdf = renderPrintable(doc, { kind: 'fillin', results, perPage: 2, pageSize: '6x9', includeAnswerPage: true, largePrint: false, title: 'Number fill-in' });
    const svg = [...made.pages.puzzle, ...made.pages.answer];
    expect(svg).toHaveLength(pdf.length);
    const texts = (json: string) => [...json.matchAll(/"text":"([^"]*)"/g)].map((m) => m[1]);
    expect(texts(JSON.stringify(svg[0])).length).toBeGreaterThan(10);
    svg.forEach((page, i) => expect(texts(JSON.stringify(page))).toEqual(texts(JSON.stringify(pdf[i]!.page.elements))));
    expect(spaceList(results[0]!, true)[0]).toMatch(/^Across from row \d+, column \d+, \d+ squares: \d+$/);
  });
});
