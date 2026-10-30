import { describe, expect, it } from 'vitest';
import { getTrim, pageLimitsFor, spineWidth } from '@lib/kdp';
import { BOOK_DEFAULTS } from '@lib/book/defaults';
import { BOOK_PLAN_LIMITS, planBook } from '@lib/book/plan';
import { defaultBookSpec } from '@lib/book/spec';
import { formatWidth, parseBookSearch } from './book';
import {
  addSection,
  blockText,
  calculatePlan,
  calculatorLinks,
  moveSection,
  parsePlannerSearch,
  PLANNER_DEFAULTS,
  PLANNER_EXAMPLE,
  PLANNER_LIMITS,
  plannerAnnouncement,
  plannerSearch,
  plannerSummary,
  removeSection,
  sectionName,
  type PlannerSection,
  type PlannerSettings,
} from './planner';

const MIXED_QUERY = '?plan-sections=w50-2-6.s50-4-9.m20-1-4&plan-trim=8.5x11&plan-paper=cream';

const settings = (overrides: Partial<PlannerSettings> = {}): PlannerSettings => ({ ...PLANNER_DEFAULTS, ...overrides });
const mixed = () => parsePlannerSearch(MIXED_QUERY);
const planOf = (value: PlannerSettings) => {
  const outcome = calculatePlan(value);
  if (!outcome.ok) throw new Error(outcome.message);
  return outcome.plan;
};

describe('parsePlannerSearch and plannerSearch', () => {
  it('reads a mixed plan', () => {
    const value = mixed();
    expect(value.sections.map(({ type, count, perPage, solutionsPerPage }) => [type, count, perPage, solutionsPerPage])).toEqual([
      ['wordsearch', '50', 2, 6],
      ['sudoku', '50', 4, 9],
      ['maze', '20', 1, 4],
    ]);
    expect(value.sections.map((s) => s.id)).toEqual([1, 2, 3]);
    expect(value).toMatchObject({ trim: '8.5x11', paper: 'black-cream', startOnRight: true, units: 'in' });
    expect(value.frontMatter).toEqual(PLANNER_DEFAULTS.frontMatter);
  });

  it('writes only what differs from the defaults, after the sections, trim and paper', () => {
    expect(plannerSearch(mixed())).toBe(MIXED_QUERY);
    const value = settings({
      frontMatter: { title: true, copyright: false, belongsTo: true, howToPlay: false },
      startOnRight: false,
      units: 'mm',
    });
    expect(plannerSearch(value)).toBe(
      '?plan-sections=w100-1-4&plan-trim=8.5x11&plan-paper=white&plan-front=tb&plan-right=off&plan-units=mm',
    );
    expect(plannerSearch(settings({ frontMatter: { title: false, copyright: false, belongsTo: false, howToPlay: false } }))).toContain(
      'plan-front=none',
    );
  });

  it('round-trips every setting', () => {
    const value = settings({
      sections: mixed().sections,
      frontMatter: { title: false, copyright: true, belongsTo: true, howToPlay: true },
      startOnRight: false,
      trim: '6x9',
      paper: 'black-white',
      units: 'mm',
    });
    expect(parsePlannerSearch(plannerSearch(value))).toEqual(value);
  });

  it('keeps the page’s other parameters', () => {
    expect(plannerSearch(mixed(), '?ref=nav&plan-trim=6x9')).toBe(`?ref=nav&${MIXED_QUERY.slice(1)}`);
  });

  it('falls back quietly, one value at a time', () => {
    const value = parsePlannerSearch('?plan-sections=w50-3-12.x9-1-6.m-1-4.s12345-1-6.s7&plan-trim=nope&plan-paper=gold&plan-right=maybe&plan-front=tz');
    expect(value.sections.map(({ type, count, perPage, solutionsPerPage }) => [type, count, perPage, solutionsPerPage])).toEqual([
      ['wordsearch', '50', 1, BOOK_DEFAULTS.solutionsPerPage],
      ['sudoku', '7', 1, BOOK_DEFAULTS.solutionsPerPage],
    ]);
    expect(value).toMatchObject({ trim: PLANNER_DEFAULTS.trim, paper: PLANNER_DEFAULTS.paper, startOnRight: true });
    expect(value.frontMatter).toEqual({ title: true, copyright: false, belongsTo: false, howToPlay: false });
    expect(parsePlannerSearch('?plan-sections=zzz').sections).toEqual(PLANNER_DEFAULTS.sections);
    expect(parsePlannerSearch('').sections).toEqual(PLANNER_DEFAULTS.sections);
  });

  it('gives a section without its numbers the book defaults for the trim', () => {
    const at = (trim: string) => parsePlannerSearch(`?plan-sections=w50.s50&plan-trim=${trim}`).sections.map((s) => [s.perPage, s.solutionsPerPage]);
    expect(at('8.5x11')).toEqual([[1, 4], [1, 4]]);
    // 4 word search answers don't fit a 5 × 8 page: the largest count that does.
    expect(at('5x8')).toEqual([[1, 2], [1, 4]]);
  });

  it('keeps a count outside the allowed range so its error shows', () => {
    expect(parsePlannerSearch('?plan-sections=w0-1-6.s5000-1-6').sections.map((s) => s.count)).toEqual(['0', '5000']);
  });

  it('takes its limits from the book builder’s', () => {
    expect(PLANNER_LIMITS).toBe(BOOK_PLAN_LIMITS);
  });

  it(`reads at most ${PLANNER_LIMITS.sections} sections`, () => {
    const query = `?plan-sections=${Array(PLANNER_LIMITS.sections + 2).fill('w10-1-6').join('.')}`;
    expect(parsePlannerSearch(query).sections).toHaveLength(PLANNER_LIMITS.sections);
  });
});

describe('calculatePlan', () => {
  it('plans the book from the settings', () => {
    const value = mixed();
    expect(planOf(value)).toEqual(
      planBook({
        sections: [
          { type: 'wordsearch', count: 50, perPage: 2, solutionsPerPage: 6 },
          { type: 'sudoku', count: 50, perPage: 4, solutionsPerPage: 9 },
          { type: 'maze', count: 20, perPage: 1, solutionsPerPage: 4 },
        ],
        frontMatter: value.frontMatter,
        startOnRight: true,
        trim: getTrim('8.5x11'),
        paper: 'black-cream',
      }),
    );
  });

  it.each([
    ['', 'Enter the number of puzzles.'],
    ['4.5', 'Enter a whole number of puzzles, such as 50.'],
    ['0', `Enter 1 to ${PLANNER_LIMITS.puzzlesPerSection} puzzles.`],
    [String(PLANNER_LIMITS.puzzlesPerSection + 1), `Enter 1 to ${PLANNER_LIMITS.puzzlesPerSection} puzzles.`],
  ])('rejects a count of "%s" on that section’s field', (count, message) => {
    const value = mixed();
    value.sections[1] = { ...value.sections[1]!, count };
    expect(calculatePlan(value)).toEqual({ ok: false, field: 'section-2-count', message });
  });

  it('keeps KDP limit problems in the plan, not as a field error', () => {
    const outcome = calculatePlan(settings({ sections: [{ id: 1, type: 'maze', count: '5', perPage: 1, solutionsPerPage: 4 }] }));
    expect(outcome.ok).toBe(true);
    if (outcome.ok) expect(outcome.plan.issues[0]!.code).toBe('page-count-too-low');
  });
});

describe('section list', () => {
  const list = (): PlannerSection[] => mixed().sections;

  it('adds a section with the first unused type and a fresh id', () => {
    const one = PLANNER_DEFAULTS.sections;
    expect(addSection(one, '8.5x11').at(-1)).toMatchObject({ id: 2, type: 'sudoku', count: '50', perPage: 1, solutionsPerPage: 4 });
    expect(addSection(list(), '8.5x11').at(-1)).toMatchObject({ id: 4, type: 'wordsearch', solutionsPerPage: 4 });
    expect(addSection(list(), '5x8').at(-1)).toMatchObject({ id: 4, type: 'wordsearch', solutionsPerPage: 2 });
  });

  it(`adds nothing past ${PLANNER_LIMITS.sections} sections`, () => {
    let sections = list();
    for (let i = 0; i < 10; i++) sections = addSection(sections, '8.5x11');
    expect(sections).toHaveLength(PLANNER_LIMITS.sections);
  });

  it('removes a section but never the last one', () => {
    expect(removeSection(list(), 2).map((s) => s.type)).toEqual(['wordsearch', 'maze']);
    expect(removeSection(PLANNER_DEFAULTS.sections, 1)).toEqual(PLANNER_DEFAULTS.sections);
  });

  it('moves a section up or down, and not past either end', () => {
    expect(moveSection(list(), 3, -1).map((s) => s.type)).toEqual(['wordsearch', 'maze', 'sudoku']);
    expect(moveSection(list(), 1, 1).map((s) => s.type)).toEqual(['sudoku', 'wordsearch', 'maze']);
    expect(moveSection(list(), 1, -1)).toEqual(list());
    expect(moveSection(list(), 3, 1)).toEqual(list());
  });

  it('names sections by type, numbering only repeated types', () => {
    const sections = [...list(), { id: 4, type: 'sudoku' as const, count: '10', perPage: 1 as const, solutionsPerPage: 6 }];
    expect(sections.map((_, i) => sectionName(sections, i))).toEqual([
      'Word search',
      'Sudoku (section 2)',
      'Maze',
      'Sudoku (section 4)',
    ]);
  });
});

describe('wording', () => {
  it('describes every block with its pages', () => {
    const value = mixed();
    const plan = planOf(value);
    expect(plan.blocks.map((b) => blockText(b, value.sections))).toEqual([
      { pages: 'Page 1', label: 'Title page' },
      { pages: 'Page 2', label: 'Copyright page' },
      { pages: 'Page 3', label: '“This book belongs to” page' },
      { pages: 'Page 4', label: 'How to play: word search' },
      { pages: 'Page 5', label: 'How to play: sudoku' },
      { pages: 'Page 6', label: 'How to play: maze' },
      { pages: 'Pages 7–31', label: 'Word search: 50 puzzles, 2 per page' },
      { pages: 'Page 32', label: 'Blank, so the sudoku section starts on a right-hand page' },
      { pages: 'Pages 33–45', label: 'Sudoku: 50 puzzles, 4 per page (the last page has 2)' },
      { pages: 'Page 46', label: 'Blank, so the maze section starts on a right-hand page' },
      { pages: 'Pages 47–66', label: 'Maze: 20 puzzles, 1 per page' },
      { pages: 'Pages 67–75', label: 'Word search solutions: 6 per page (the last page has 2)' },
      { pages: 'Pages 76–81', label: 'Sudoku solutions: 9 per page (the last page has 5)' },
      { pages: 'Pages 82–86', label: 'Maze solutions: 4 per page' },
    ]);
  });

  it('explains the solutions blank and the even-count blank', () => {
    const value = settings({
      sections: [{ id: 1, type: 'sudoku', count: '31', perPage: 1, solutionsPerPage: 4 }],
      frontMatter: { title: false, copyright: false, belongsTo: true, howToPlay: false },
    });
    const plan = planOf(value);
    expect(plan.blocks.map((b) => blockText(b, value.sections).label)).toEqual([
      '“This book belongs to” page',
      'Blank, so the sudoku section starts on a right-hand page',
      'Sudoku: 31 puzzles, 1 per page',
      'Blank, so the solutions start on a right-hand page',
      'Sudoku solutions: 4 per page (the last page has 3)',
    ]);
    // 1 + 30 + 8 = 39\u00A0pages, so KDP's rounding adds one.
    const even = { ...value, startOnRight: false, sections: [{ ...value.sections[0]!, count: '30' }] };
    expect(planOf(even).blocks.at(-1)).toMatchObject({ kind: 'blank', reason: 'even-page-count' });
    expect(blockText(planOf(even).blocks.at(-1)!, even.sections).label).toBe(
      'Blank, because KDP prints an even number of pages',
    );
  });

  it('summarises the plan for Copy result', () => {
    const value = mixed();
    const plan = planOf(value);
    const summary = plannerSummary(plan, value, 'https://example.com/kdp-calculators');
    expect(summary.split('\n')).toEqual([
      'Page plan: 86\u00A0pages, 8.5\u00A0× 11\u00A0in, black ink, cream paper',
      'Page 1: Title page',
      'Page 2: Copyright page',
      'Page 3: “This book belongs to” page',
      'Page 4: How to play: word search',
      'Page 5: How to play: sudoku',
      'Page 6: How to play: maze',
      'Pages 7–31: Word search: 50 puzzles, 2 per page',
      'Page 32: Blank, so the sudoku section starts on a right-hand page',
      'Pages 33–45: Sudoku: 50 puzzles, 4 per page (the last page has 2)',
      'Page 46: Blank, so the maze section starts on a right-hand page',
      'Pages 47–66: Maze: 20 puzzles, 1 per page',
      'Pages 67–75: Word search solutions: 6 per page (the last page has 2)',
      'Pages 76–81: Sudoku solutions: 9 per page (the last page has 5)',
      'Pages 82–86: Maze solutions: 4 per page',
      'Blank pages: 2',
      `Spine width: ${formatWidth(spineWidth(86, 'black-cream'), 'in')}`,
      `https://example.com/kdp-calculators${MIXED_QUERY}#page-count-planner`,
    ]);
  });

  it('puts the issue in the summary instead of a spine width', () => {
    const value = settings({ sections: [{ id: 1, type: 'maze', count: '5', perPage: 1, solutionsPerPage: 4 }] });
    const plan = planOf(value);
    const summary = plannerSummary(plan, value, 'https://example.com/kdp-calculators');
    const { min } = pageLimitsFor(getTrim(value.trim), value.paper)!;
    expect(summary).toContain(`below the minimum of ${min}`);
    expect(summary).not.toContain('Spine width');
  });

  it('announces the total, blanks and spine, or the problem', () => {
    const value = mixed();
    expect(plannerAnnouncement(calculatePlan(value), value)).toBe(
      `86\u00A0pages, 2 of them blank. Spine width ${formatWidth(spineWidth(86, 'black-cream'), 'in')}.`,
    );
    const bad = { ...value, sections: [{ ...value.sections[0]!, count: '' }] };
    expect(plannerAnnouncement(calculatePlan(bad), bad)).toBe('Enter the number of puzzles.');
  });
});

describe('calculatorLinks', () => {
  it('opens the spine and cover calculators with the page count, paper and trim', () => {
    const value = { ...mixed(), units: 'mm' as const };
    const links = calculatorLinks(planOf(value), value);
    expect(links.spine).toBe('/kdp-spine-calculator?pages=86&paper=cream&trim=8.5x11&units=mm');
    expect(links.cover).toBe('/kdp-cover-calculator?trim=8.5x11&pages=86&paper=cream&units=mm');
    expect(parseBookSearch(links.spine.split('?')[1]!)).toMatchObject({ pages: '86', paper: 'black-cream' });
    expect(parseBookSearch(links.cover.split('?')[1]!)).toMatchObject({ pages: '86', trim: '8.5x11' });
  });
});

describe('PLANNER_DEFAULTS', () => {
  it('starts from the book builder’s defaults', () => {
    const spec = defaultBookSpec();
    expect(PLANNER_DEFAULTS).toMatchObject({ trim: spec.trim, paper: spec.paper, startOnRight: spec.startOnRight, frontMatter: spec.frontMatter });
    expect(PLANNER_DEFAULTS.sections).toEqual([{ id: 1, type: 'wordsearch', count: '100', perPage: 1, solutionsPerPage: spec.solutions.perPage }]);
  });
});

describe('PLANNER_EXAMPLE', () => {
  it('is the mixed book the hub describes: 50 word searches, 50 sudoku, 20 mazes', () => {
    expect(PLANNER_EXAMPLE.sections.map((s) => [s.type, s.count])).toEqual([
      ['wordsearch', '50'],
      ['sudoku', '50'],
      ['maze', '20'],
    ]);
    expect(PLANNER_EXAMPLE.sections.map((s) => [s.perPage, s.solutionsPerPage])).toEqual([
      [2, BOOK_DEFAULTS.solutionsPerPage],
      [4, BOOK_DEFAULTS.solutionsPerPage],
      [1, BOOK_DEFAULTS.solutionsPerPage],
    ]);
    const plan = planOf(PLANNER_EXAMPLE);
    expect(plan.issues).toEqual([]);
    expect(plan.blankPages).toBeGreaterThan(0);
  });
});
