import {
  planBook,
  PUZZLES_PER_PAGE,
  SOLUTIONS_PER_PAGE,
  type BookPlan,
  type FrontMatter,
  type PlanBlock,
  type PuzzlesPerPage,
} from '@lib/book/plan';
import { formatPages, getTrim, inkPaperPhrase, PAPERBACK_TRIMS, type InkPaperId } from '@lib/kdp';
import type { PuzzleKind } from '@lib/workers/protocol';
import { kdpCalculators } from '@config/nav';
import { bookSearch, formatWidth, paperFromParam, paperParam, type Units } from './book';
import { coverSearch } from './cover';

/*
 * Page count planner: form settings, URL state, validation, the breakdown's wording and
 * the summary as pure functions over planBook() (src/lib/book/plan.ts). The island
 * (src/components/tools/planner) only wires these to signals and the DOM.
 */

/** One row of the section list. `count` is the raw text of its field; `id` is a stable key, not saved in the URL. */
export interface PlannerSection {
  id: number;
  type: PuzzleKind;
  count: string;
  perPage: PuzzlesPerPage;
  solutionsPerPage: number;
}

export interface PlannerSettings {
  sections: PlannerSection[];
  frontMatter: FrontMatter;
  startOnRight: boolean;
  trim: string;
  paper: InkPaperId;
  units: Units;
}

interface PuzzleTypeInfo {
  label: string;
  /** One letter in the URL. */
  letter: string;
  /** Solutions per page for a new section of this type. */
  solutionsPerPage: number;
}

export const PUZZLE_TYPES: Record<PuzzleKind, PuzzleTypeInfo> = {
  wordsearch: { label: 'Word search', letter: 'w', solutionsPerPage: 6 },
  sudoku: { label: 'Sudoku', letter: 's', solutionsPerPage: 6 },
  maze: { label: 'Maze', letter: 'm', solutionsPerPage: 4 },
};
const TYPE_ORDER = Object.keys(PUZZLE_TYPES) as PuzzleKind[];
const TYPE_FROM_LETTER = new Map(TYPE_ORDER.map((type) => [PUZZLE_TYPES[type].letter, type]));

/**
 * The planner's limits, in one place. Not KDP rules: the page limits catch a book that is
 * too long. Both will grow as Phase 2 adds puzzle types (more types, more mixed books).
 */
export const PLANNER_LIMITS = {
  /** The longest section list; a book this mixed is already unusual. */
  sections: 6,
  /** Most puzzles in one section. */
  puzzlesPerSection: 999,
} as const;
const NEW_SECTION_COUNT = '50';

export const PLANNER_DEFAULTS: PlannerSettings = {
  sections: [{ id: 1, type: 'wordsearch', count: '100', perPage: 1, solutionsPerPage: 6 }],
  frontMatter: { title: true, copyright: true, belongsTo: false, howToPlay: true },
  startOnRight: true,
  trim: '8.5x11',
  paper: 'black-white',
  units: 'in',
};

/** The mixed book the hub uses as its worked example and no-JS table. */
export const PLANNER_EXAMPLE: PlannerSettings = {
  ...PLANNER_DEFAULTS,
  sections: [
    { id: 1, type: 'wordsearch', count: '50', perPage: 2, solutionsPerPage: 6 },
    { id: 2, type: 'sudoku', count: '50', perPage: 4, solutionsPerPage: 9 },
    { id: 3, type: 'maze', count: '20', perPage: 1, solutionsPerPage: 4 },
  ],
};

/**
 * URL parameters, prefixed because the planner is embedded in the hub page. Sections are
 * one compact parameter, `<type letter><count>-<per page>-<solutions per page>` joined by
 * dots: `plan-sections=w50-2-6.s50-4-9.m20-1-4` is 50 word searches 2 per page with 6
 * solutions per page, then 50 sudoku 4 per page (9), then 20 mazes 1 per page (4). Front
 * matter is the letters of the pages that are on (`tcbh`: title, copyright, belongs-to,
 * how-to-play; `none` for none), written only when not the default, like `plan-right=off`
 * and `plan-units=mm`.
 */
export const PLANNER_PARAMS = {
  sections: 'plan-sections',
  trim: 'plan-trim',
  paper: 'plan-paper',
  front: 'plan-front',
  right: 'plan-right',
  units: 'plan-units',
} as const;

const FRONT_LETTERS: [keyof FrontMatter, string][] = [
  ['title', 't'],
  ['copyright', 'c'],
  ['belongsTo', 'b'],
  ['howToPlay', 'h'],
];
const TRIM_IDS = new Set(PAPERBACK_TRIMS.trims.map((t) => t.id));
const WHOLE = /^\d+$/;
/** A section token; counts up to 4 digits are kept so an out-of-range count shows its error. */
const SECTION_TOKEN = /^([a-z])(\d{1,4})(?:-(\d+))?(?:-(\d+))?$/;

const isPerPage = (n: number): n is PuzzlesPerPage => (PUZZLES_PER_PAGE as readonly number[]).includes(n);
const isSolutionsPerPage = (n: number) => n >= SOLUTIONS_PER_PAGE.min && n <= SOLUTIONS_PER_PAGE.max;

function parseSections(value: string | null): PlannerSection[] {
  const sections: PlannerSection[] = [];
  for (const token of (value ?? '').split('.')) {
    const match = SECTION_TOKEN.exec(token);
    const type = match && TYPE_FROM_LETTER.get(match[1]!);
    if (!match || !type || sections.length === PLANNER_LIMITS.sections) continue;
    const perPage = Number(match[3] ?? 1);
    const solutions = Number(match[4] ?? NaN);
    sections.push({
      id: sections.length + 1,
      type,
      count: String(Number(match[2])),
      perPage: isPerPage(perPage) ? perPage : 1,
      solutionsPerPage: isSolutionsPerPage(solutions) ? solutions : PUZZLE_TYPES[type].solutionsPerPage,
    });
  }
  return sections.length > 0 ? sections : PLANNER_DEFAULTS.sections;
}

function parseFront(value: string | null): FrontMatter {
  if (value === null) return PLANNER_DEFAULTS.frontMatter;
  const front = { title: false, copyright: false, belongsTo: false, howToPlay: false };
  for (const [key, letter] of FRONT_LETTERS) front[key] = value.includes(letter);
  return front;
}

const frontParam = (front: FrontMatter): string =>
  FRONT_LETTERS.filter(([key]) => front[key])
    .map(([, letter]) => letter)
    .join('') || 'none';

/** Reads the plan from a query string. Unknown or invalid values quietly fall back to the defaults. */
export function parsePlannerSearch(search: string): PlannerSettings {
  const params = new URLSearchParams(search);
  const trim = params.get(PLANNER_PARAMS.trim) ?? '';
  const units = params.get(PLANNER_PARAMS.units);
  return {
    sections: parseSections(params.get(PLANNER_PARAMS.sections)),
    frontMatter: parseFront(params.get(PLANNER_PARAMS.front)),
    startOnRight: params.get(PLANNER_PARAMS.right) !== 'off',
    trim: TRIM_IDS.has(trim) ? trim : PLANNER_DEFAULTS.trim,
    paper: paperFromParam(params.get(PLANNER_PARAMS.paper)) ?? PLANNER_DEFAULTS.paper,
    units: units === 'mm' || units === 'in' ? units : PLANNER_DEFAULTS.units,
  };
}

/** The query string with the plan written into `current`; other parameters keep their place. */
export function plannerSearch(settings: PlannerSettings, current = ''): string {
  const params = new URLSearchParams(current);
  for (const name of Object.values(PLANNER_PARAMS)) params.delete(name);
  const sections = settings.sections
    .map((s) => {
      const count = s.count.trim();
      return `${PUZZLE_TYPES[s.type].letter}${WHOLE.test(count) ? Number(count) : 0}-${s.perPage}-${s.solutionsPerPage}`;
    })
    .join('.');
  params.set(PLANNER_PARAMS.sections, sections);
  params.set(PLANNER_PARAMS.trim, settings.trim);
  params.set(PLANNER_PARAMS.paper, paperParam(settings.paper));
  const front = frontParam(settings.frontMatter);
  if (front !== frontParam(PLANNER_DEFAULTS.frontMatter)) params.set(PLANNER_PARAMS.front, front);
  if (!settings.startOnRight) params.set(PLANNER_PARAMS.right, 'off');
  if (settings.units !== PLANNER_DEFAULTS.units) params.set(PLANNER_PARAMS.units, settings.units);
  return `?${params}`;
}

export type PlannerOutcome = { ok: true; plan: BookPlan } | { ok: false; field: string; message: string };

/** The id of a section's puzzle count field, also its error's `field`. */
export const countField = (section: PlannerSection): string => `section-${section.id}-count`;

function countError(raw: string): string | null {
  const count = raw.trim();
  if (count === '') return 'Enter the number of puzzles.';
  if (!WHOLE.test(count)) return 'Enter a whole number of puzzles, such as 50.';
  const n = Number(count);
  if (n < 1 || n > PLANNER_LIMITS.puzzlesPerSection) return `Enter 1 to ${PLANNER_LIMITS.puzzlesPerSection} puzzles.`;
  return null;
}

/** The plan, or the first section count that can't be planned. KDP limit problems stay in `plan.issues`. */
export function calculatePlan(settings: PlannerSettings): PlannerOutcome {
  for (const section of settings.sections) {
    const message = countError(section.count);
    if (message) return { ok: false, field: countField(section), message };
  }
  return {
    ok: true,
    plan: planBook({
      sections: settings.sections.map(({ type, count, perPage, solutionsPerPage }) => ({
        type,
        count: Number(count),
        perPage,
        solutionsPerPage,
      })),
      frontMatter: settings.frontMatter,
      startOnRight: settings.startOnRight,
      trim: getTrim(settings.trim),
      paper: settings.paper,
    }),
  };
}

/** A new section at the end: the first type not used yet, 50 puzzles, one per page. */
export function addSection(sections: readonly PlannerSection[]): PlannerSection[] {
  if (sections.length >= PLANNER_LIMITS.sections) return [...sections];
  const type = TYPE_ORDER.find((t) => !sections.some((s) => s.type === t)) ?? TYPE_ORDER[0]!;
  const id = Math.max(0, ...sections.map((s) => s.id)) + 1;
  return [
    ...sections,
    { id, type, count: NEW_SECTION_COUNT, perPage: 1, solutionsPerPage: PUZZLE_TYPES[type].solutionsPerPage },
  ];
}

/** Removes a section; a book always keeps one. */
export function removeSection(sections: readonly PlannerSection[], id: number): PlannerSection[] {
  return sections.length > 1 ? sections.filter((s) => s.id !== id) : [...sections];
}

/** Moves a section one place up (-1) or down (1); a move past either end changes nothing. */
export function moveSection(sections: readonly PlannerSection[], id: number, delta: -1 | 1): PlannerSection[] {
  const list = [...sections];
  const from = list.findIndex((s) => s.id === id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= list.length) return list;
  [list[from], list[to]] = [list[to]!, list[from]!];
  return list;
}

const repeated = (sections: readonly { type: PuzzleKind }[], type: PuzzleKind) =>
  sections.filter((s) => s.type === type).length > 1;

/** "Word search", or "Sudoku (section 2)" when the book has more than one sudoku section. */
export function sectionName(sections: readonly { type: PuzzleKind }[], index: number): string {
  const { type } = sections[index]!;
  const label = PUZZLE_TYPES[type].label;
  return repeated(sections, type) ? `${label} (section ${index + 1})` : label;
}

/** "the sudoku section", or "sudoku section 2" when the type repeats. */
function sectionPhrase(sections: readonly { type: PuzzleKind }[], index: number): string {
  const { type } = sections[index]!;
  const label = PUZZLE_TYPES[type].label.toLowerCase();
  return repeated(sections, type) ? `${label} section ${index + 1}` : `the ${label} section`;
}

const lastPage = (block: { perPage: number; lastPageItems: number }) =>
  block.lastPageItems < block.perPage ? ` (the last page has ${block.lastPageItems})` : '';

/** The page range and a plain description of one block of the plan. */
export function blockText(block: PlanBlock, sections: readonly { type: PuzzleKind }[]): { pages: string; label: string } {
  const pages = block.pages === 1 ? `Page ${block.firstPage}` : `Pages ${block.firstPage}–${block.lastPage}`;
  const label = (() => {
    switch (block.kind) {
      case 'title':
        return 'Title page';
      case 'copyright':
        return 'Copyright page';
      case 'belongs-to':
        return '“This book belongs to” page';
      case 'how-to-play':
        return `How to play: ${PUZZLE_TYPES[block.type].label.toLowerCase()}`;
      case 'puzzles':
        return `${sectionName(sections, block.section)}: ${block.items} puzzles, ${block.perPage} per page${lastPage(block)}`;
      case 'solutions':
        return `${sectionName(sections, block.section)} solutions: ${block.perPage} per page${lastPage(block)}`;
      case 'blank':
        if (block.reason === 'even-page-count') return 'Blank, because KDP prints an even number of pages';
        return block.before === 'solutions'
          ? 'Blank, so the solutions start on a right-hand page'
          : `Blank, so ${sectionPhrase(sections, block.section)} starts on a right-hand page`;
    }
  })();
  return { pages, label };
}

/** Shown with any blank pages: KDP gives no number, so none is invented. */
export const BLANK_PAGES_NOTE =
  'KDP can reject a book with too many blank pages and doesn’t say how many is too many, so keep them to the ones your layout needs.';

/** The anchor of the planner on the hub page. */
export const PLANNER_ANCHOR = 'page-count-planner';

/** Plain-text summary for "Copy result". `pageUrl` is the page's absolute URL without a query. */
export function plannerSummary(plan: BookPlan, settings: PlannerSettings, pageUrl: string, current = ''): string {
  const trim = getTrim(settings.trim);
  return [
    `Page plan: ${formatPages(plan.totalPages)}, ${trim.label}, ${inkPaperPhrase(settings.paper)}`,
    ...plan.blocks.map((block) => {
      const { pages, label } = blockText(block, settings.sections);
      return `${pages}: ${label}`;
    }),
    `Blank pages: ${plan.blankPages}`,
    ...(plan.spineWidth === null ? [] : [`Spine width: ${formatWidth(plan.spineWidth, settings.units)}`]),
    ...plan.issues.map((issue) => issue.message),
    `${pageUrl}${plannerSearch(settings, current)}#${PLANNER_ANCHOR}`,
  ].join('\n');
}

/** Short text for the polite live region. */
export function plannerAnnouncement(outcome: PlannerOutcome, settings: PlannerSettings): string {
  if (!outcome.ok) return outcome.message;
  const { plan } = outcome;
  const issue = plan.issues[0];
  if (issue) return `${formatPages(plan.totalPages)}. ${issue.message}`;
  const blanks = plan.blankPages === 0 ? 'none of them blank' : `${plan.blankPages} of them blank`;
  return `${formatPages(plan.totalPages)}, ${blanks}. Spine width ${formatWidth(plan.spineWidth!, settings.units)}.`;
}

const [spineCalculator, coverCalculator] = kdpCalculators;

/** Links that open the spine and cover calculators with the plan's page count, paper and trim. */
export function calculatorLinks(plan: BookPlan, settings: PlannerSettings): { spine: string; cover: string } {
  const book = { pages: String(plan.totalPages), paper: settings.paper, trim: settings.trim, units: settings.units };
  return { spine: `${spineCalculator!.href}${bookSearch(book)}`, cover: `${coverCalculator!.href}${coverSearch(book)}` };
}
