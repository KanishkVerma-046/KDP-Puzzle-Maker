import { describe, expect, it } from 'vitest';
import { getTrim, PAPERBACK_TRIMS, INK_PAPERS, pageLimitsFor, spineWidth, type InkPaperId } from '@lib/kdp';
import { planBook, type BookPlanInput, type FrontMatter, type PlanBlock, type PlanSection } from './plan';

const ALL_FRONT: FrontMatter = { title: true, copyright: true, belongsTo: true, howToPlay: true };
const NO_FRONT: FrontMatter = { title: false, copyright: false, belongsTo: false, howToPlay: false };

const input = (overrides: Partial<BookPlanInput> = {}): BookPlanInput => ({
  sections: [{ type: 'wordsearch', count: 50, perPage: 1, solutionsPerPage: 6 }],
  frontMatter: ALL_FRONT,
  startOnRight: true,
  trim: getTrim('8.5x11'),
  paper: 'black-white',
  ...overrides,
});

const MIXED: PlanSection[] = [
  { type: 'wordsearch', count: 50, perPage: 2, solutionsPerPage: 6 },
  { type: 'sudoku', count: 50, perPage: 4, solutionsPerPage: 9 },
  { type: 'maze', count: 20, perPage: 1, solutionsPerPage: 4 },
];

const ofKind = <K extends PlanBlock['kind']>(plan: ReturnType<typeof planBook>, kind: K) =>
  plan.blocks.filter((b): b is PlanBlock & { kind: K } => b.kind === kind);

/** "kind first–last" for each block, to compare layouts at a glance. */
const layout = (plan: ReturnType<typeof planBook>) =>
  plan.blocks.map((b) => `${b.kind}${'type' in b ? `:${b.type}` : ''} ${b.firstPage}–${b.lastPage}`);

describe('planBook: a single section', () => {
  it('lays out front matter, puzzles and solutions in the fixed order', () => {
    const plan = planBook(input());
    expect(layout(plan)).toEqual([
      'title 1–1',
      'copyright 2–2',
      'belongs-to 3–3',
      'how-to-play:wordsearch 4–4',
      'puzzles:wordsearch 5–54',
      'solutions:wordsearch 55–63',
      'blank 64–64',
    ]);
    expect(plan.pagesBeforeRounding).toBe(63);
    expect(plan.totalPages).toBe(64);
    expect(plan.blankPages).toBe(1);
    expect(plan.blocks.at(-1)).toMatchObject({ kind: 'blank', reason: 'even-page-count' });
    expect(plan.spineWidth).toBe(spineWidth(64, 'black-white'));
    expect(plan.issues).toEqual([]);
  });

  it('fills the last page partly when the count does not divide evenly', () => {
    const plan = planBook(input());
    expect(plan.blocks.find((b) => b.kind === 'solutions')).toMatchObject({
      items: 50,
      perPage: 6,
      pages: 9,
      lastPageItems: 2,
    });
    expect(plan.blocks.find((b) => b.kind === 'puzzles')).toMatchObject({ pages: 50, lastPageItems: 1 });
  });
});

describe('planBook: mixed sections', () => {
  it('starts every puzzle section and the solutions on a right-hand page', () => {
    const plan = planBook(input({ sections: MIXED, frontMatter: { ...ALL_FRONT, belongsTo: false } }));
    expect(layout(plan)).toEqual([
      'title 1–1',
      'copyright 2–2',
      'how-to-play:wordsearch 3–3',
      'how-to-play:sudoku 4–4',
      'how-to-play:maze 5–5',
      'blank 6–6',
      'puzzles:wordsearch 7–31',
      'blank 32–32',
      'puzzles:sudoku 33–45',
      'blank 46–46',
      'puzzles:maze 47–66',
      'solutions:wordsearch 67–75',
      'solutions:sudoku 76–81',
      'solutions:maze 82–86',
    ]);
    expect(plan.pagesBeforeRounding).toBe(86);
    expect(plan.totalPages).toBe(86);
    expect(plan.blankPages).toBe(3);
    expect(plan.blocks[5]).toMatchObject({ kind: 'blank', reason: 'start-on-right', before: 'puzzles', section: 0 });
    expect(plan.blocks[9]).toMatchObject({ kind: 'blank', reason: 'start-on-right', before: 'puzzles', section: 2 });
    for (const block of plan.blocks) expect(block.firstPage % 2 === 1 || block.kind !== 'puzzles').toBe(true);
  });

  it('records each section and its last page fill', () => {
    const plan = planBook(input({ sections: MIXED }));
    const solutions = ofKind(plan, 'solutions');
    expect(solutions.map((b) => [b.section, b.pages, b.lastPageItems])).toEqual([
      [0, 9, 2],
      [1, 6, 5],
      [2, 5, 4],
    ]);
    const puzzles = ofKind(plan, 'puzzles');
    expect(puzzles.map((b) => [b.section, b.pages, b.lastPageItems])).toEqual([
      [0, 25, 2],
      [1, 13, 2],
      [2, 20, 1],
    ]);
  });

  it('runs sections on without blanks when startOnRight is off', () => {
    const plan = planBook(input({ sections: MIXED, frontMatter: { ...ALL_FRONT, belongsTo: false }, startOnRight: false }));
    expect(layout(plan)).toEqual([
      'title 1–1',
      'copyright 2–2',
      'how-to-play:wordsearch 3–3',
      'how-to-play:sudoku 4–4',
      'how-to-play:maze 5–5',
      'puzzles:wordsearch 6–30',
      'puzzles:sudoku 31–43',
      'puzzles:maze 44–63',
      'solutions:wordsearch 64–72',
      'solutions:sudoku 73–78',
      'solutions:maze 79–83',
      'blank 84–84',
    ]);
    expect(plan.blankPages).toBe(1);
  });

  it('adds one how-to-play page per type, in order of first use', () => {
    const sections: PlanSection[] = [
      { type: 'sudoku', count: 30, perPage: 1, solutionsPerPage: 6 },
      { type: 'wordsearch', count: 30, perPage: 1, solutionsPerPage: 6 },
      { type: 'sudoku', count: 30, perPage: 2, solutionsPerPage: 6 },
    ];
    const plan = planBook(input({ sections, frontMatter: { ...NO_FRONT, howToPlay: true } }));
    expect(plan.blocks.filter((b) => b.kind === 'how-to-play').map((b) => b.type)).toEqual(['sudoku', 'wordsearch']);
  });
});

describe('planBook: front matter', () => {
  const single: PlanSection[] = [{ type: 'sudoku', count: 30, perPage: 1, solutionsPerPage: 4 }];

  it('starts with the puzzles when there is no front matter', () => {
    const plan = planBook(input({ sections: single, frontMatter: NO_FRONT }));
    expect(layout(plan)).toEqual(['puzzles:sudoku 1–30', 'solutions:sudoku 31–38']);
    expect(plan.blocks[1]).toMatchObject({ pages: 8, lastPageItems: 2 });
    expect(plan.totalPages).toBe(38);
    expect(plan.blankPages).toBe(0);
  });

  it('keeps the order when some pages are off', () => {
    expect(layout(planBook(input({ sections: single, frontMatter: { ...NO_FRONT, copyright: true } })))[0]).toBe(
      'copyright 1–1',
    );
    const plan = planBook(input({ sections: single, frontMatter: { ...NO_FRONT, title: true, belongsTo: true } }));
    expect(layout(plan)).toEqual(['title 1–1', 'belongs-to 2–2', 'puzzles:sudoku 3–32', 'solutions:sudoku 33–40']);
  });

  it('adds a blank before the solutions only when they would start on a left-hand page', () => {
    const odd: PlanSection[] = [{ type: 'sudoku', count: 31, perPage: 1, solutionsPerPage: 4 }];
    const plan = planBook(input({ sections: odd, frontMatter: NO_FRONT }));
    expect(layout(plan)).toEqual(['puzzles:sudoku 1–31', 'blank 32–32', 'solutions:sudoku 33–40']);
    expect(plan.blocks[1]).toMatchObject({ reason: 'start-on-right', before: 'solutions' });
    expect(layout(planBook(input({ sections: odd, frontMatter: NO_FRONT, startOnRight: false })))).toEqual([
      'puzzles:sudoku 1–31',
      'solutions:sudoku 32–39',
      'blank 40–40',
    ]);
  });
});

describe('planBook: solutions per page', () => {
  it.each([
    [4, 4, 1, 4],
    [4, 5, 2, 1],
    [9, 9, 1, 9],
    [9, 1, 1, 1],
    [4, 1, 1, 1],
    [9, 100, 12, 1],
    [5, 100, 20, 5],
  ])('%i per page, %i puzzles → %i pages, %i on the last', (perPage, count, pages, last) => {
    const plan = planBook(
      input({ sections: [{ type: 'maze', count, perPage: 1, solutionsPerPage: perPage }], frontMatter: NO_FRONT }),
    );
    expect(plan.blocks.find((b) => b.kind === 'solutions')).toMatchObject({ pages, lastPageItems: last, perPage });
  });
});

describe('planBook: without solutions', () => {
  it('leaves out the solutions and their right-hand blank', () => {
    const plan = planBook(input({ sections: MIXED, solutions: false }));
    expect(ofKind(plan, 'solutions')).toEqual([]);
    expect(plan.blocks.filter((b) => b.kind === 'blank' && b.reason === 'start-on-right' && b.before === 'solutions')).toEqual([]);
    expect(layout(plan).at(-1)).toMatch(/^(puzzles:maze|blank) /);
  });

  it('includes them by default', () => {
    expect(ofKind(planBook(input()), 'solutions')).toHaveLength(1);
  });
});

describe('planBook: KDP page limits', () => {
  it('rounds an odd total up to even with a blank page at the end', () => {
    const plan = planBook(input({ startOnRight: false, frontMatter: NO_FRONT }));
    // 50 puzzles + 9 solution pages = 59.
    expect(plan.pagesBeforeRounding).toBe(59);
    expect(plan.totalPages).toBe(60);
    expect(plan.blocks.at(-1)).toMatchObject({ kind: 'blank', reason: 'even-page-count', firstPage: 60 });
  });

  it('gives an issue with the limits below the minimum', () => {
    const plan = planBook(
      input({ sections: [{ type: 'sudoku', count: 10, perPage: 1, solutionsPerPage: 9 }], frontMatter: NO_FRONT }),
    );
    const { min, max } = pageLimitsFor(getTrim('8.5x11'), 'black-white')!;
    expect(plan.totalPages).toBe(12);
    expect(plan.issues).toHaveLength(1);
    expect(plan.issues[0]!.code).toBe('page-count-too-low');
    expect(plan.issues[0]!.message).toContain(`minimum of ${min}`);
    expect(plan.issues[0]!.message).toContain(`${min}–${max}\u00A0pages`);
    expect(plan.spineWidth).toBeNull();
  });

  it('gives an issue with the limits above the maximum for the trim and paper', () => {
    const { max } = pageLimitsFor(getTrim('8.5x11'), 'black-cream')!;
    const plan = planBook(
      input({
        sections: [{ type: 'sudoku', count: max, perPage: 1, solutionsPerPage: 9 }],
        frontMatter: NO_FRONT,
        paper: 'black-cream',
      }),
    );
    expect(plan.issues.map((i) => i.code)).toEqual(['page-count-too-high']);
    expect(plan.issues[0]!.message).toContain(`maximum of ${max}`);
    expect(plan.spineWidth).toBeNull();
  });

  it('accepts exactly the maximum', () => {
    const trim = getTrim('6x9');
    const { max } = pageLimitsFor(trim, 'black-white')!;
    const book = (count: number) =>
      planBook(
        input({
          sections: [{ type: 'maze', count, perPage: 1, solutionsPerPage: 9 }],
          frontMatter: NO_FRONT,
          startOnRight: false,
          trim,
        }),
      );
    // The largest count whose puzzles and solutions fit: count + ceil(count / 9) pages.
    let count = 1;
    while (count + 1 + Math.ceil((count + 1) / 9) <= max) count++;
    expect(book(count).totalPages).toBe(max);
    expect(book(count).issues).toEqual([]);
    expect(book(count + 1).issues.map((i) => i.code)).toEqual(['page-count-too-high']);
  });

  it('reports a trim that is not available with the paper', () => {
    const pair = PAPERBACK_TRIMS.trims
      .flatMap((trim) => INK_PAPERS.types.map((p) => [trim, p.id as InkPaperId] as const))
      .find(([trim, paper]) => pageLimitsFor(trim, paper) === null);
    expect(pair).toBeDefined();
    const plan = planBook(input({ trim: pair![0], paper: pair![1] }));
    expect(plan.issues.map((i) => i.code)).toEqual(['ink-paper-unavailable']);
    expect(plan.limits).toBeNull();
    expect(plan.spineWidth).toBeNull();
  });
});

describe('planBook: invariants', () => {
  const cases: BookPlanInput[] = [true, false].flatMap((startOnRight) =>
    [ALL_FRONT, NO_FRONT, { ...NO_FRONT, title: true }, { ...ALL_FRONT, copyright: false }].flatMap((frontMatter) =>
      [MIXED, MIXED.slice(1), [MIXED[2]!]].map((sections) => input({ startOnRight, frontMatter, sections })),
    ),
  );

  it.each(cases.map((c, i) => [i, c] as const))('case %i covers every page exactly once', (_, value) => {
    const plan = planBook(value);
    let next = 1;
    for (const block of plan.blocks) {
      expect(block.firstPage).toBe(next);
      expect(block.lastPage - block.firstPage + 1).toBe(block.pages);
      next = block.lastPage + 1;
    }
    expect(next - 1).toBe(plan.totalPages);
    expect(plan.totalPages % 2).toBe(0);
    expect(plan.blankPages).toBe(plan.blocks.filter((b) => b.kind === 'blank').reduce((n, b) => n + b.pages, 0));
    if (value.startOnRight) {
      for (const block of plan.blocks.filter((b) => b.kind === 'puzzles')) expect(block.firstPage % 2).toBe(1);
      expect(plan.blocks.find((b) => b.kind === 'solutions')!.firstPage % 2).toBe(1);
    }
  });

  it('is deterministic and leaves its input alone', () => {
    const value = input({ sections: MIXED });
    const frozen = structuredClone(value);
    Object.freeze(value.sections);
    value.sections.forEach((s) => Object.freeze(s));
    expect(planBook(value)).toEqual(planBook(value));
    expect(value).toEqual(frozen);
  });
});

describe('planBook: impossible input', () => {
  const section = (patch: Partial<PlanSection>): PlanSection[] => [
    { type: 'sudoku', count: 30, perPage: 1, solutionsPerPage: 6, ...patch } as PlanSection,
  ];

  it.each([
    ['no sections', [], /at least one puzzle section/],
    ['a count of 0', section({ count: 0 }), /whole number from 1/],
    ['a fractional count', section({ count: 2.5 }), /whole number from 1/],
    ['3 puzzles per page', section({ perPage: 3 as 1 }), /1, 2 or 4/],
    ['0 solutions per page', section({ solutionsPerPage: 0 }), /1 to 9/],
    ['10 solutions per page', section({ solutionsPerPage: 10 }), /1 to 9/],
  ])('throws on %s', (_, sections, message) => {
    expect(() => planBook(input({ sections: sections as PlanSection[] }))).toThrow(message);
  });
});
