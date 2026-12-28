import { characterProblem, printedTitle } from '@lib/printable-text';
import { creditDefault, fitNonogramPage, isSheetCount, printableLayout, SHEET_COUNTS, type PrintablePageSize, type SheetCount } from '@lib/pdf/fit';
import type { NonogramResult } from '@lib/puzzles';
// Leaf modules, not the @lib/puzzles barrel: the engine stays out of the page bundle.
import { isNonogramSize, isNonogramSource, NONOGRAM_SIZES, type NonogramSize, type NonogramSource } from '@lib/puzzles/nonogram/limits';
import { NONOGRAM_PICTURES } from '@lib/puzzles/nonogram/pictures';
import type { JobItem } from '@lib/workers';
import { isPageSize, onOff, pageSizeOptions, parseSeed, slugify } from './generator';

export { pageSizeLabel, pageSizeOptions, parseSeed, type PageSizeOption } from './generator';

/*
 * The nonogram maker (/nonogram-maker) as pure functions: settings and their URL form, the
 * picture count and fit checks and what would make a refused set work, the worker job, and
 * the words the page shows. The island state lives in src/components/tools/nonogram/state.ts.
 */

export interface NonogramMakerSettings {
  title: string;
  source: NonogramSource;
  size: NonogramSize;
  puzzles: number;
  perPage: SheetCount;
  answerPage: boolean;
  largePrint: boolean;
  pageSize: PrintablePageSize;
  /** The credit line; null follows the page size. */
  credit: boolean | null;
  seed: number;
}

export const NONOGRAM_LIMITS = { maxPuzzles: 50, titleMax: 60 } as const;
export const PER_PAGE_COUNTS = SHEET_COUNTS;

export const NONOGRAM_DEFAULTS: NonogramMakerSettings = {
  title: 'Nonograms',
  source: 'pictures',
  size: 10,
  puzzles: 1,
  perPage: 1,
  answerPage: true,
  largePrint: false,
  pageSize: 'letter',
  credit: null,
  seed: 2026,
};

export const gridName = (size: number): string => `${size}\u00a0×\u00a0${size}`;

export const pictureCount = (size: NonogramSize): number => NONOGRAM_PICTURES[size].length;

export const sourceOptions = [
  { value: 'pictures', label: 'Pictures' },
  { value: 'random', label: 'Random patterns' },
] as const satisfies readonly { value: NonogramSource; label: string }[];

/** Whether some page size holds one puzzle with these settings (large print leaves no room for the biggest grid). */
const fitsSomewhere = (s: NonogramMakerSettings): boolean =>
  pageSizeOptions()
    .flatMap((option) => ('options' in option ? option.options : [option]))
    .some(({ value }) => fits({ ...s, pageSize: value, perPage: 1, puzzles: 1, title: '' }));

/** The grid size menu, with a size no page can hold disabled. */
export const sizeOptions = (s: NonogramMakerSettings): { value: string; label: string; disabled: boolean }[] =>
  NONOGRAM_SIZES.map((size) => ({
    value: String(size),
    label: s.source === 'pictures' ? `${gridName(size)} (${pictureCount(size)} pictures)` : gridName(size),
    disabled: size !== s.size && !fitsSomewhere({ ...s, size }),
  }));

/** Reads settings from a query string; unknown or invalid values fall back one by one. */
export function parseNonogramSearch(search: string): NonogramMakerSettings {
  const params = new URLSearchParams(search);
  const d = NONOGRAM_DEFAULTS;
  const title = params.get('title');
  const page = params.get('page') ?? '';
  const per = Number(params.get('per'));
  const size = Number(params.get('size'));
  const source = params.get('source') ?? '';
  const puzzles = params.get('puzzles') ?? '';
  const count = /^\d{1,2}$/.test(puzzles) ? Number(puzzles) : 0;
  return {
    title: title === null ? d.title : title.slice(0, NONOGRAM_LIMITS.titleMax),
    source: isNonogramSource(source) ? source : d.source,
    size: isNonogramSize(size) ? size : d.size,
    puzzles: count >= 1 && count <= NONOGRAM_LIMITS.maxPuzzles ? count : d.puzzles,
    perPage: isSheetCount(per) ? per : d.perPage,
    answerPage: onOff(params.get('answers')) ?? d.answerPage,
    largePrint: onOff(params.get('lp')) ?? d.largePrint,
    pageSize: isPageSize(page) ? page : d.pageSize,
    credit: onOff(params.get('credit')),
    seed: parseSeed(params.get('seed') ?? '') ?? d.seed,
  };
}

/** The query string for the settings: what differs from the defaults, seed always; never the typed title. */
export function nonogramSearch(s: NonogramMakerSettings): string {
  const d = NONOGRAM_DEFAULTS;
  const params = new URLSearchParams();
  if (s.source !== d.source) params.set('source', s.source);
  if (s.size !== d.size) params.set('size', String(s.size));
  if (s.puzzles !== d.puzzles) params.set('puzzles', String(s.puzzles));
  if (s.perPage !== d.perPage) params.set('per', String(s.perPage));
  if (!s.answerPage) params.set('answers', 'off');
  if (s.largePrint) params.set('lp', 'on');
  if (s.pageSize !== d.pageSize) params.set('page', s.pageSize);
  if (s.credit !== null) params.set('credit', s.credit ? 'on' : 'off');
  params.set('seed', String(s.seed));
  return `?${params}`;
}

/** More puzzles than there are pictures: said plainly, never filled with repeats. */
export function countProblem(s: NonogramMakerSettings): string | null {
  if (s.source !== 'pictures' || s.puzzles <= pictureCount(s.size)) return null;
  const most = pictureCount(s.size);
  return `There are ${most} pictures at ${gridName(s.size)}, and no picture is used twice. Choose ${most} puzzles or fewer, or random patterns.`;
}

/** Whether the PDF's own fit check accepts these settings. */
export function fits(s: NonogramMakerSettings): boolean {
  const { pageSize, largePrint, credit, perPage, puzzles, size, source } = s;
  const { box } = printableLayout(pageSize, { page: 1, credit: credit ?? creditDefault(pageSize), largePrint });
  const title = printedTitle(s.title, largePrint);
  // The first and the last page: the shortest and the longest heading.
  return [...new Set([0, Math.floor((puzzles - 1) / perPage) * perPage])].every(
    (first) => fitNonogramPage(box, { mode: 'puzzle', largePrint, ...(title && { title }), perPage, total: puzzles, first, size, named: source === 'pictures' }).ok,
  );
}

/** The puzzles-per-page counts the page holds with everything else as it is. */
export const perPageAllowed = (s: NonogramMakerSettings): SheetCount[] => PER_PAGE_COUNTS.filter((perPage) => fits({ ...s, perPage }));

/** The page size menu, with any trim that can't hold even one puzzle of this size disabled. */
export const nonogramPageOptions = (s: NonogramMakerSettings) =>
  pageSizeOptions().map((option) =>
    'options' in option ? { ...option, options: option.options.map((o) => ({ ...o, disabled: o.value !== s.pageSize && !fits({ ...s, pageSize: o.value, perPage: 1 }) })) } : option,
  );

const listOf = (parts: readonly string[], join: 'and' | 'or') =>
  parts.length > 1 ? `${parts.slice(0, -1).join(', ')}${join === 'or' && parts.length > 2 ? ',' : ''} ${join} ${parts.at(-1)}` : parts[0]!;

/** The largest grid under the chosen one that fits and has enough pictures, or null. */
const smallerGrid = (s: NonogramMakerSettings): NonogramSize | null =>
  [...NONOGRAM_SIZES].reverse().find((size) => size < s.size && !countProblem({ ...s, size }) && fits({ ...s, size })) ?? null;

/** The settings besides grid size and puzzles per page that can make room, as they are named. */
function roomier(s: NonogramMakerSettings): { name: string; patch: Partial<NonogramMakerSettings> }[] {
  return [
    ...(s.pageSize !== 'letter' ? [{ name: 'the Letter page size', patch: { pageSize: 'letter' } }] : []),
    ...(s.largePrint ? [{ name: 'large print off', patch: { largePrint: false } }] : []),
  ];
}

/** Several changes at once, the fewest first: settings, then a smaller grid, then one puzzle a page. */
function together(s: NonogramMakerSettings): string | null {
  const settings = roomier(s);
  const choices = [[], ...settings.map((c) => [c]), ...(settings.length > 1 ? [settings] : [])];
  for (const chosen of choices) {
    const base: NonogramMakerSettings = Object.assign({ ...s, perPage: 1 as const }, ...chosen.map((c) => c.patch));
    const size = fits(base) ? base.size : smallerGrid(base);
    if (size === null) continue;
    const parts = [...chosen.map((c) => c.name), ...(size < s.size ? [`the ${gridName(size)} grid`] : [])];
    const per = s.perPage > 1 ? '1 puzzle per page' : '';
    if (parts.length === 0) return `Choose ${per}.`;
    return `Choose ${listOf(parts, 'and')}${per && `, then ${per}`}.`;
  }
  return null;
}

/**
 * Why the puzzles don't fit the page, naming only changes that were checked and do fit;
 * null when they fit. Nothing is changed for the visitor.
 */
export function fitProblem(s: NonogramMakerSettings): string | null {
  if (fits(s)) return null;
  const lead = 'These puzzles don’t fit the page.';
  if (s.title && fits({ ...s, title: '' })) return 'This title is too long for this page. Shorten it.';

  const ways: string[] = [];
  const perPage = perPageAllowed(s)
    .filter((n) => n < s.perPage)
    .at(-1);
  if (perPage) ways.push(`${perPage} ${perPage === 1 ? 'puzzle' : 'puzzles'} per page`);
  const size = smallerGrid(s);
  if (size !== null) ways.push(`the ${gridName(size)} grid`);
  for (const { name, patch } of roomier(s)) if (fits({ ...s, ...patch })) ways.push(name);
  if (ways.length > 0) return `${lead} Choose ${listOf(ways, 'or')}.`;

  const several = together(s);
  return several ? `${lead} ${several}` : lead;
}

/** A problem with the title's characters or length on this page, or null. */
export function titleProblem(s: NonogramMakerSettings): string | null {
  if (!s.title) return null;
  const characters = characterProblem('The title', s.title, s.largePrint);
  if (characters) return characters;
  // The smallest grid on a page of its own: all that is left to fail is the heading.
  const small = { ...s, size: NONOGRAM_SIZES[0], perPage: 1 as const };
  return !fits(small) && fits({ ...small, title: '' }) ? 'This title is too long for this page. Shorten it.' : null;
}

/**
 * The worker job: one item a puzzle. A picture puzzle takes its place in the seeded order of
 * the set, so no picture comes twice; only for settings that pass `countProblem`.
 */
export function nonogramJobItems(s: Pick<NonogramMakerSettings, 'size' | 'puzzles' | 'source' | 'seed'>): Extract<JobItem<'nonogram'>, { kind: 'nonogram' }>[] {
  const { size, source, seed } = s;
  return Array.from({ length: s.puzzles }, (_, place) => ({
    kind: 'nonogram' as const,
    label: `p${place + 1}`,
    options: { size, source, ...(source === 'pictures' && { deck: { seed, place } }) },
  }));
}

/** "easter-nonograms.pdf" from the title; "nonograms.pdf" without one. */
export function pdfFileName(title: string): string {
  const slug = slugify(title).replace(/-?nonograms?$/, '');
  return slug ? `${slug}-nonograms.pdf` : 'nonograms.pdf';
}

/** Each line's numbers in words: "Row 1: 2, 3". */
export const clueLines = (name: 'Row' | 'Column', clues: readonly (readonly number[])[]): string[] =>
  clues.map((runs, i) => `${name} ${i + 1}: ${runs.length ? runs.join(', ') : '0'}`);

/** A picture's rows in words, for the text answer. */
export const shadedLines = (puzzle: NonogramResult): string[] =>
  puzzle.rows.map((row, r) => `Row ${r + 1}: ${[...row.matchAll(/#+/g)].map((m) => (m[0].length === 1 ? `column ${m.index + 1}` : `columns ${m.index + 1} to ${m.index + m[0].length}`)).join(', ') || 'none'}`);

/** One line for screen readers: the puzzles shown. */
export function nonogramSummary(results: readonly NonogramResult[], { first = 0, total = results.length, answers = false }: { first?: number; total?: number; answers?: boolean } = {}): string {
  const puzzles = results.map((result, i) => {
    const size = result.settings.size;
    const body = answers ? (result.name ? `the picture is: ${result.name}` : 'the pattern shaded in') : 'with numbers for every row and column';
    return `${total > 1 ? `Puzzle ${first + i + 1}: ` : ''}${gridName(size)} grid, ${body}.`;
  });
  return `Nonogram. ${puzzles.join(' ')}`;
}
