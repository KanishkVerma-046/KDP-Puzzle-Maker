import { characterProblem, printedTitle } from '@lib/printable-text';
import { creditDefault, fillinGroups, fitFillinPage, isSheetCount, printableLayout, SHEET_COUNTS, type PrintablePageSize, type SheetCount } from '@lib/pdf/fit';
import type { FillinResult } from '@lib/puzzles';
// A leaf module, not the @lib/puzzles barrel: the engine stays out of the page bundle.
import { FILLIN_SIZES, FILLIN_SPECS, isFillinSize, type FillinSize } from '@lib/puzzles/fillin/limits';
import type { JobItem } from '@lib/workers';
import { isPageSize, onOff, pageSizeOptions, parseSeed, slugify } from './generator';

export { pageSizeLabel, pageSizeOptions, parseSeed, type PageSizeOption } from './generator';

/*
 * The number fill-in maker (/number-fill-in-maker) as pure functions: settings and their URL
 * form, the fit check and what would make a refused page fit, the worker job, and the words
 * the page shows. The island state lives in src/components/tools/fillin/state.ts.
 */

export interface FillinMakerSettings {
  title: string;
  /** Grid side. */
  size: FillinSize;
  puzzles: number;
  perPage: SheetCount;
  answerPage: boolean;
  largePrint: boolean;
  pageSize: PrintablePageSize;
  /** The credit line; null follows the page size. */
  credit: boolean | null;
  seed: number;
}

export const FILLIN_LIMITS = { maxPuzzles: 50, titleMax: 60 } as const;
export const PER_PAGE_COUNTS = SHEET_COUNTS;

export const FILLIN_DEFAULTS: FillinMakerSettings = {
  title: 'Number fill-in',
  size: 13,
  puzzles: 1,
  perPage: 1,
  answerPage: true,
  largePrint: false,
  pageSize: 'letter',
  credit: null,
  seed: 2026,
};

export const gridName = (size: number): string => `${size}\u00a0×\u00a0${size}`;

/** Whether some page size holds one puzzle with these settings (large print leaves no room for the biggest grid). */
const fitsSomewhere = (s: FillinMakerSettings): boolean =>
  pageSizeOptions()
    .flatMap((option) => ('options' in option ? option.options : [option]))
    .some(({ value }) => fits({ ...s, pageSize: value, perPage: 1, puzzles: 1, title: '' }));

/** The grid size menu, with a size no page can hold disabled. */
export const sizeOptions = (s: FillinMakerSettings): { value: string; label: string; disabled: boolean }[] =>
  FILLIN_SIZES.map((size) => ({
    value: String(size),
    label: `${gridName(size)} (${FILLIN_SPECS[size].minNumbers} to ${FILLIN_SPECS[size].maxNumbers} numbers)`,
    disabled: size !== s.size && !fitsSomewhere({ ...s, size }),
  }));

/** Reads settings from a query string; unknown or invalid values fall back one by one. */
export function parseFillinSearch(search: string): FillinMakerSettings {
  const params = new URLSearchParams(search);
  const d = FILLIN_DEFAULTS;
  const title = params.get('title');
  const page = params.get('page') ?? '';
  const per = Number(params.get('per'));
  const size = Number(params.get('size'));
  const puzzles = params.get('puzzles') ?? '';
  const count = /^\d{1,2}$/.test(puzzles) ? Number(puzzles) : 0;
  return {
    title: title === null ? d.title : title.slice(0, FILLIN_LIMITS.titleMax),
    size: isFillinSize(size) ? size : d.size,
    puzzles: count >= 1 && count <= FILLIN_LIMITS.maxPuzzles ? count : d.puzzles,
    perPage: isSheetCount(per) ? per : d.perPage,
    answerPage: onOff(params.get('answers')) ?? d.answerPage,
    largePrint: onOff(params.get('lp')) ?? d.largePrint,
    pageSize: isPageSize(page) ? page : d.pageSize,
    credit: onOff(params.get('credit')),
    seed: parseSeed(params.get('seed') ?? '') ?? d.seed,
  };
}

/** The query string for the settings: what differs from the defaults, seed always; never the typed title. */
export function fillinSearch(s: FillinMakerSettings): string {
  const d = FILLIN_DEFAULTS;
  const params = new URLSearchParams();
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

/** Whether the PDF's own fit check accepts these settings. */
export function fits(s: FillinMakerSettings): boolean {
  const { pageSize, largePrint, credit, perPage, puzzles, size } = s;
  const { box } = printableLayout(pageSize, { page: 1, credit: credit ?? creditDefault(pageSize), largePrint });
  const title = printedTitle(s.title, largePrint);
  // The first and the last page: the shortest and the longest heading.
  return [...new Set([0, Math.floor((puzzles - 1) / perPage) * perPage])].every(
    (first) => fitFillinPage(box, { mode: 'puzzle', largePrint, ...(title && { title }), perPage, total: puzzles, first, size }).ok,
  );
}

/** The puzzles-per-page counts the page holds with everything else as it is. */
export const perPageAllowed = (s: FillinMakerSettings): SheetCount[] => PER_PAGE_COUNTS.filter((perPage) => fits({ ...s, perPage }));

/** The page size menu, with any trim that can't hold even one puzzle of this size disabled. */
export const fillinPageOptions = (s: FillinMakerSettings) =>
  pageSizeOptions().map((option) =>
    'options' in option ? { ...option, options: option.options.map((o) => ({ ...o, disabled: o.value !== s.pageSize && !fits({ ...s, pageSize: o.value, perPage: 1 }) })) } : option,
  );

const listOf = (parts: readonly string[], join: 'and' | 'or') =>
  parts.length > 1 ? `${parts.slice(0, -1).join(', ')}${join === 'or' && parts.length > 2 ? ',' : ''} ${join} ${parts.at(-1)}` : parts[0]!;

/** The largest grid under the chosen one that fits, or null. */
const smallerGrid = (s: FillinMakerSettings): FillinSize | null => [...FILLIN_SIZES].reverse().find((size) => size < s.size && fits({ ...s, size })) ?? null;

/** The settings besides grid size and puzzles per page that can make room, as they are named. */
function roomier(s: FillinMakerSettings): { name: string; patch: Partial<FillinMakerSettings> }[] {
  return [
    ...(s.pageSize !== 'letter' ? [{ name: 'the Letter page size', patch: { pageSize: 'letter' } }] : []),
    ...(s.largePrint ? [{ name: 'large print off', patch: { largePrint: false } }] : []),
  ];
}

/** Several changes at once, the fewest first: settings, then a smaller grid, then one puzzle a page. */
function together(s: FillinMakerSettings): string | null {
  const settings = roomier(s);
  const choices = [[], ...settings.map((c) => [c]), ...(settings.length > 1 ? [settings] : [])];
  for (const chosen of choices) {
    const base: FillinMakerSettings = Object.assign({ ...s, perPage: 1 as const }, ...chosen.map((c) => c.patch));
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
export function fitProblem(s: FillinMakerSettings): string | null {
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
export function titleProblem(s: FillinMakerSettings): string | null {
  if (!s.title) return null;
  const characters = characterProblem('The title', s.title, s.largePrint);
  if (characters) return characters;
  // The smallest grid on a page of its own: all that is left to fail is the heading.
  const small = { ...s, size: FILLIN_SIZES[0], perPage: 1 as const };
  return !fits(small) && fits({ ...small, title: '' }) ? 'This title is too long for this page. Shorten it.' : null;
}

/** The worker job: one item a puzzle, each seeded by its place in the set. */
export const fillinJobItems = (s: Pick<FillinMakerSettings, 'size' | 'puzzles'>): Extract<JobItem<'fillin'>, { kind: 'fillin' }>[] =>
  Array.from({ length: s.puzzles }, (_, index) => ({ kind: 'fillin' as const, label: `p${index + 1}`, options: { size: s.size } }));

/** "easter-number-fill-in.pdf" from the title; "number-fill-in.pdf" without one. */
export function pdfFileName(title: string): string {
  const slug = slugify(title).replace(/-?number-fill-in$/, '');
  return slug ? `${slug}-number-fill-in.pdf` : 'number-fill-in.pdf';
}

/** The numbers of a puzzle by length, as one line. */
export const numberList = (result: FillinResult): string =>
  fillinGroups(result)
    .map(({ length, numbers }) => `${length} digits: ${numbers.join(', ')}`)
    .join('. ');

/** The spaces of a puzzle in words, with the number in each on an answer page. */
export const spaceList = (result: FillinResult, answers: boolean): string[] =>
  [...result.entries]
    .sort((a, b) => a.direction.localeCompare(b.direction) || a.row - b.row || a.col - b.col)
    .map((e) => `${e.direction === 'across' ? 'Across' : 'Down'} from row ${e.row + 1}, column ${e.col + 1}, ${e.length} squares${answers ? `: ${e.number}` : ''}`);

/** One line for screen readers: the puzzles shown. */
export function fillinSummary(results: readonly FillinResult[], { first = 0, total = results.length, answers = false }: { first?: number; total?: number; answers?: boolean } = {}): string {
  const puzzles = results.map((result, i) => {
    const size = result.settings.size;
    const body = answers ? `${result.entries.length} numbers filled in` : `${result.entries.length} numbers to place. ${numberList(result)}`;
    return `${total > 1 ? `Puzzle ${first + i + 1}: ` : ''}${gridName(size)} grid, ${body}.`;
  });
  return `Number fill-in. ${puzzles.join(' ')}`;
}
