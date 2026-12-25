import { describe, expect, it } from 'vitest';
import { deriveSeed } from '@lib/puzzles/rng';
import { wordSearchPresets } from '@lib/puzzles/wordsearch/presets';
import { loadWordLists } from '@lib/wordlists/catalog';
import type { SudokuResult } from '@lib/puzzles';
import type { PuzzleItem } from '@lib/workers';
import { runJobNow } from '@lib/workers/run-now';
import { bookOrder, jobLabel, planJobs, type BookJobPlan } from './jobs';
import { layoutBook } from './layout';
import { levelCounts, sudokuLevels } from './sections';
import { defaultBookSpec, defaultSection, type BookSpec, type SectionSpec } from './spec';

const wordLists = Object.fromEntries(loadWordLists().map((list) => [list.id, list]));
const context = { wordLists };
const book = (sections: SectionSpec[], patch: Partial<BookSpec> = {}): BookSpec => ({ ...defaultBookSpec(), ...patch, sections });
const plan = (spec: BookSpec) => planJobs(layoutBook(spec, context), context);
const ofSection = (jobs: BookJobPlan, section: number) => {
  const { first, count } = jobs.sections[section]!;
  return jobs.items.slice(first, first + count);
};

const MIXED: SectionSpec[] = [
  { ...defaultSection('wordsearch'), count: 6, words: { source: 'themes', themes: ['animals', 'ocean', 'garden'] }, wordsPerPuzzle: 12 },
  { ...defaultSection('sudoku', 's2'), count: 8, difficulty: { easy: 25, medium: 25, hard: 25, expert: 25 } },
  { ...defaultSection('maze', 's3'), count: 4, audience: 'adults', difficulty: 'medium', size: { cols: 20, rows: 26 }, algorithm: 'wilson', endpoints: 'corners' },
];

describe('planJobs', () => {
  it('makes one item per puzzle, labelled by its section’s id and its place in the section', () => {
    const jobs = plan(book(MIXED, { seed: 99 }));
    expect(jobs.ok).toBe(true);
    expect(jobs.bookSeed).toBe(99);
    expect(jobs.items.map((i) => i.label)).toEqual([
      ...Array.from({ length: 6 }, (_, i) => `s1-p${i + 1}`),
      ...Array.from({ length: 8 }, (_, i) => `s2-p${i + 1}`),
      ...Array.from({ length: 4 }, (_, i) => `s3-p${i + 1}`),
    ]);
    expect(jobLabel('s2', 16)).toBe('s2-p17');
    expect(jobs.sections).toEqual([
      { section: 0, type: 'wordsearch', first: 0, count: 6, order: 'as-generated' },
      { section: 1, type: 'sudoku', first: 6, count: 8, order: 'as-generated' },
      { section: 2, type: 'maze', first: 14, count: 4, order: 'as-generated' },
    ]);
    // Every puzzle's seed is deriveSeed(bookSeed, label): all different.
    expect(new Set(jobs.items.map((i) => deriveSeed(99, i.label))).size).toBe(jobs.items.length);
  });

  it('gives each puzzle its section’s settings', () => {
    const jobs = plan(book(MIXED));
    const preset = wordSearchPresets.medium;
    expect(ofSection(jobs, 0).map((i) => i.options)).toEqual(
      ['animals', 'ocean', 'garden', 'animals', 'ocean', 'garden'].map((theme) => ({
        words: wordLists[theme]!.words,
        wordCount: 12,
        size: 15,
        directions: preset.directions,
        filler: preset.filler,
      })),
    );
    expect(ofSection(jobs, 1).map((i) => i.options)).toEqual(['easy', 'medium', 'hard', 'expert', 'easy', 'medium', 'hard', 'expert'].map((difficulty) => ({ difficulty })));
    expect(ofSection(jobs, 2).map((i) => i.options)).toEqual(Array(4).fill({ cols: 20, rows: 26, algorithm: 'wilson', endpoints: 'corners' }));
  });

  it('never changes a section’s puzzles when another section changes', () => {
    const before = plan(book(MIXED));
    const changed = plan(book([MIXED[0]!, { ...MIXED[1]!, count: 30, difficulty: 'expert', perPage: 4 } as SectionSpec, MIXED[2]!]));
    expect(ofSection(changed, 0)).toEqual(ofSection(before, 0));
    expect(ofSection(changed, 2)).toEqual(ofSection(before, 2));
    const first = plan(book([{ ...MIXED[0]!, count: 40, gridSize: 18 } as SectionSpec, MIXED[1]!, MIXED[2]!]));
    expect(ofSection(first, 1)).toEqual(ofSection(before, 1));
    expect(ofSection(first, 2)).toEqual(ofSection(before, 2));
  });

  it('keeps the labels of a spec saved without section ids: s1, s2… by position', () => {
    const withoutIds = book(MIXED.map(({ id: _, ...rest }) => rest as SectionSpec), { seed: 99 });
    expect(plan(withoutIds).items).toEqual(plan(book(MIXED, { seed: 99 })).items);
    expect(plan(withoutIds).items.map((i) => i.label).filter((l) => l.endsWith('-p1'))).toEqual(['s1-p1', 's2-p1', 's3-p1']);
  });

  it('never changes a section’s puzzles when sections are removed, inserted or moved; only the displayed numbers shift', () => {
    const [words, sudoku, mazes] = MIXED as [SectionSpec, SectionSpec, SectionSpec];
    /** Each section's items by id, and its displayed labels. */
    const bySection = (sections: SectionSpec[]) => {
      const spec = book(sections);
      const layout = layoutBook(spec, context);
      const jobs = planJobs(layout, context);
      const labels = (s: number) => layout.pages.filter((p) => p.kind === 'puzzles').flatMap((p) => p.slots).filter((slot) => slot.section === s).map((slot) => slot.label);
      return new Map(layout.spec.sections.map((sec, s) => [sec.id, { items: ofSection(jobs, s), labels: labels(s) }]));
    };
    const before = bySection([words, sudoku, mazes]);
    const inserted = { ...defaultSection('sudoku', 's4'), count: 3 };
    for (const sections of [[words, mazes], [mazes, words, sudoku], [inserted, words, sudoku, mazes], [sudoku, inserted, mazes]]) {
      const after = bySection(sections);
      for (const [id, { items }] of after) if (id !== 's4') expect(items, id).toEqual(before.get(id)!.items);
    }
    // Moving the mazes first renumbers them from Puzzle 1; their puzzles stay the same.
    const moved = bySection([mazes, words, sudoku]);
    expect(moved.get('s3')!.labels[0]).toBe('Puzzle 1');
    expect(before.get('s3')!.labels[0]).toBe(`Puzzle ${words.count + sudoku.count + 1}`);
  });

  it('gives a section new puzzles when its variant goes up, and no other section changes', () => {
    const before = plan(book(MIXED));
    // Variant 0 keeps the labels a spec had before variants existed.
    expect(jobLabel('s2', 16, 0)).toBe('s2-p17');
    expect(jobLabel('s2', 16, 2)).toBe('s2-v2-p17');
    const rerolled = plan(book([MIXED[0]!, { ...MIXED[1]!, variant: 2 }, MIXED[2]!]));
    expect(ofSection(rerolled, 1).map((i) => i.label)).toEqual(Array.from({ length: 8 }, (_, i) => `s2-v2-p${i + 1}`));
    // Same settings, new labels, so new seeds.
    expect(ofSection(rerolled, 1).map((i) => i.options)).toEqual(ofSection(before, 1).map((i) => i.options));
    expect(ofSection(rerolled, 0)).toEqual(ofSection(before, 0));
    expect(ofSection(rerolled, 2)).toEqual(ofSection(before, 2));
    const seeds = (jobs: BookJobPlan) => ofSection(jobs, 1).map((i) => deriveSeed(jobs.bookSeed, i.label));
    expect(seeds(rerolled).filter((seed) => seeds(before).includes(seed))).toEqual([]);
  });

  it('makes different puzzles for a rerolled section and the same ones for the rest', async () => {
    const small: SectionSpec[] = [
      { ...MIXED[0]!, count: 2 } as SectionSpec,
      { ...MIXED[1]!, count: 2, difficulty: 'easy' } as SectionSpec,
    ];
    const run = async (sections: SectionSpec[]) => {
      const jobs = plan(book(sections));
      return (await runJobNow({ jobId: 't', bookSeed: jobs.bookSeed, items: jobs.items })) as PuzzleItem[];
    };
    const before = await run(small);
    const after = await run([small[0]!, { ...small[1]!, variant: 1 }]);
    expect(after.slice(0, 2).map((i) => i.result)).toEqual(before.slice(0, 2).map((i) => i.result));
    for (const i of [2, 3]) expect(after[i]!.result).not.toEqual(before[i]!.result);
  });

  it('is deterministic', () => {
    expect(plan(book(MIXED))).toEqual(plan(structuredClone(book(MIXED))));
  });

  it('lets each word search choose its own words from its list, by its own seed', async () => {
    const jobs = plan(book([{ ...MIXED[0]!, count: 3 }]));
    const results = (await runJobNow({ jobId: 't', bookSeed: jobs.bookSeed, items: jobs.items })) as PuzzleItem[];
    for (const [i, item] of results.entries()) {
      expect(item.seed).toBe(deriveSeed(jobs.bookSeed, jobs.items[i]!.label));
      const words = item.kind === 'wordsearch' ? item.result.settings.words : [];
      expect(words).toHaveLength(12);
      expect(new Set(words).size).toBe(12);
      for (const w of words) expect(wordLists[['animals', 'ocean', 'garden'][i]!]!.words).toContain(w);
    }
  });

  it('refuses a word list shorter than the words per puzzle, naming the section and the list', () => {
    const jobs = plan(book([{ ...defaultSection('wordsearch'), words: { source: 'custom', list: ['Apple', 'Banana', 'Cherry', 'Grape', 'Lemon'] }, wordsPerPuzzle: 8 }]));
    expect(jobs.ok).toBe(false);
    expect(jobs.issues).toEqual([
      {
        code: 'word-list-too-short',
        severity: 'error',
        section: 0,
        path: 'sections[0].wordsPerPuzzle',
        message: 'Section 1 (Word Search): Your word list has 5 words; each puzzle needs 8. Choose 5 or fewer words per puzzle.',
      },
    ]);
    const theme = plan(book([{ ...defaultSection('wordsearch'), wordsPerPuzzle: 30 }]));
    expect(theme.issues[0]!.message).toBe(`Section 1 (Word Search): The “Animals” list has ${wordLists.animals!.words.length} words; each puzzle needs 30. Choose ${wordLists.animals!.words.length} or fewer words per puzzle.`);
    expect(plan(book([{ ...defaultSection('wordsearch'), words: { source: 'themes', themes: ['nope'] } }])).issues[0]!.code).toBe('word-list-missing');
  });
});

describe('sudoku difficulty mix', () => {
  it('splits the count by the percentages, leftovers to the largest remainders (ties: easier)', () => {
    expect(levelCounts({ easy: 25, medium: 25, hard: 25, expert: 25 }, 10)).toEqual({ easy: 3, medium: 3, hard: 2, expert: 2 });
    expect(levelCounts({ easy: 60, hard: 40 }, 7)).toEqual({ easy: 4, hard: 3 });
    expect(levelCounts('hard', 9)).toEqual({ hard: 9 });
  });

  it('spreads the levels evenly through the section', () => {
    expect(sudokuLevels({ difficulty: { easy: 25, medium: 25, hard: 25, expert: 25 }, count: 8 })).toEqual(['easy', 'medium', 'hard', 'expert', 'easy', 'medium', 'hard', 'expert']);
    expect(sudokuLevels({ difficulty: { easy: 60, medium: 40 }, count: 5 })).toEqual(['easy', 'medium', 'easy', 'medium', 'easy']);
    for (const count of [1, 7, 33, 100]) {
      const levels = sudokuLevels({ difficulty: { easy: 10, medium: 30, expert: 60 }, count });
      const counts = levelCounts({ easy: 10, medium: 30, expert: 60 }, count);
      for (const [level, n] of Object.entries(counts)) expect(levels.filter((l) => l === level), `${count} ${level}`).toHaveLength(n);
    }
  });

  it('puts an easiest-first section in book order by level, then rating score; labels follow the book order', () => {
    const spec = book([{ ...defaultSection('sudoku'), count: 4, difficulty: { easy: 50, hard: 50 }, order: 'easiest-first' }]);
    const jobs = plan(spec);
    expect(jobs.sections[0]!.order).toBe('easiest-first');
    const rated = (difficulty: SudokuResult['rating']['difficulty'], score: number) => ({ kind: 'sudoku', result: { rating: { difficulty, score } } }) as unknown as PuzzleItem;
    // Generated: easy (score 30), hard (90), easy (10), hard (60).
    const results = [rated('easy', 30), rated('hard', 90), rated('easy', 10), rated('hard', 60)];
    expect(bookOrder(jobs, results)).toEqual([[2, 0, 3, 1]]);
    // As generated: the item order.
    const asGenerated = plan(book([{ ...spec.sections[0]!, order: 'as-generated' } as SectionSpec]));
    expect(bookOrder(asGenerated, results)).toEqual([[0, 1, 2, 3]]);
  });
});

describe('speed', () => {
  it('lays out and plans a 300-puzzle, three-section book in about 100 ms', () => {
    const spec = book([
      { ...defaultSection('wordsearch'), count: 100, perPage: 1, words: { source: 'themes', themes: ['animals', 'ocean', 'garden', 'kitchen'] } },
      { ...defaultSection('sudoku', 's2'), count: 120, perPage: 4, difficulty: { easy: 25, medium: 25, hard: 25, expert: 25 } },
      { ...defaultSection('maze', 's3'), count: 80, perPage: 2 },
    ]);
    layoutBook(spec, context); // warm up (font metrics, JIT)
    const t0 = performance.now();
    const layout = layoutBook(spec, context);
    const jobs = planJobs(layout, context);
    const ms = performance.now() - t0;
    console.log(`book: ${layout.pageCount} pages, ${jobs.items.length} puzzles laid out and planned in ${ms.toFixed(1)} ms`);
    expect(jobs.items).toHaveLength(300);
    expect(layout.issues.filter((i) => i.severity === 'error' && !i.code.startsWith('page-count'))).toEqual([]);
    expect(ms).toBeLessThan(250);
  });
});

describe('theme words and the grid (F-020)', () => {
  const themed = (themes: string[], patch: Partial<SectionSpec> = {}) =>
    book([{ ...defaultSection('wordsearch', 's1'), count: themes.length, words: { source: 'themes', themes }, ...patch } as SectionSpec]);
  const pools = (spec: BookSpec) => plan(spec).items.map((i) => (i.kind === 'wordsearch' ? i.options.words : []));

  it('gives every theme list whole where all its words fit the grid, as before', () => {
    const all = [...Object.keys(wordLists)];
    for (const [i, words] of pools(themed(all, { gridSize: 15 })).entries()) expect(words).toEqual(wordLists[all[i]!]!.words);
  });

  it('leaves out the words longer than a smaller grid instead of refusing the theme', () => {
    const jobs = plan(themed(['thanksgiving'], { gridSize: 13 }));
    expect(jobs.ok).toBe(true);
    const [words] = pools(themed(['thanksgiving'], { gridSize: 13 }));
    expect(words!.length).toBeGreaterThanOrEqual(40);
    expect(Math.max(...words!.map((w) => w.replace(/[^\p{L}]/gu, '').length))).toBeLessThanOrEqual(13);
  });

  it.each(Object.keys(wordLists))('%s: a default section, standard and large print, makes its puzzle', async (theme) => {
    for (const largePrint of [false, true]) {
      const spec = themed([theme]);
      const layout = layoutBook({ ...spec, largePrint, solutions: { include: true, perPage: 1 } }, context);
      expect(layout.issues.filter((i) => i.severity === 'error' && !i.code.startsWith('page-count'))).toEqual([]);
      const jobs = planJobs(layout, context);
      const results = await runJobNow({ jobId: theme, bookSeed: jobs.bookSeed, items: jobs.items });
      expect(results.map((r) => r.type)).toEqual(['item']);
    }
  });

  it('says how many words fit when too few do', () => {
    const issues = layoutBook(themed(['nostalgia'], { gridSize: 10, wordsPerPuzzle: 40 }), context).issues;
    expect(issues.find((i) => i.code === 'word-list-too-short')?.message).toMatch(/has \d+ words that fit a 10 × 10 grid; each puzzle needs 40\./);
  });
});
