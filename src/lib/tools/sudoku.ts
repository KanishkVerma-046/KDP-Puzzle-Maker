import { withArticle } from '@lib/kdp';
import { creditDefault, fitSudokuSheet, printableLayout, SUDOKU_SHEET_COUNTS, type PrintablePageSize, type SudokuSheetCount } from '@lib/pdf/fit';
import { characterProblem, printedTitle } from '@lib/printable-text';
import type { SudokuDifficulty, SudokuGridSize, SudokuRating, SudokuResult, Technique } from '@lib/puzzles';
// A leaf module, not the @lib/puzzles barrel: the engine stays out of the page bundle.
import { DIFFICULTIES, SMALL_SUDOKU_LEVELS, SUDOKU_GRID_SIZES, SUDOKU_TECHNIQUES, sudokuDifficultiesFor } from '@lib/puzzles/sudoku/bands';
import type { JobItem } from '@lib/workers';
import { isPageSize, onOff, pageSizeLabel, parseSeed, slugify } from './generator';

/*
 * The sudoku maker (/sudoku-generator) as pure functions: settings and their URL form,
 * the puzzles-per-page counts the PDF fit check allows, the worker job, and the words the
 * page shows (difficulty levels, techniques, the grid as text). The island state lives in
 * src/components/tools/sudoku/state.ts.
 */

export interface SudokuMakerSettings {
  title: string;
  /** Grid side (T20b): 9, or 6 and 4 for kids, which come in easy and medium. */
  size: SudokuGridSize;
  difficulty: SudokuDifficulty;
  /** Puzzles on the page: 1, 2, 4 or 6 (limited by the page size and large print). */
  perPage: SudokuSheetCount;
  largePrint: boolean;
  pageSize: PrintablePageSize;
  answerPage: boolean;
  /** The credit line; null follows the page size (on for Letter and A4, off for KDP trims). */
  credit: boolean | null;
  /** The job's seed: puzzle N is seeded `deriveSeed(seed, 'puzzle-N')`, like a book item. */
  seed: number;
}

export const SUDOKU_LIMITS = { titleMax: 60 } as const;
export const PER_PAGE_COUNTS = SUDOKU_SHEET_COUNTS;
export { DIFFICULTIES as SUDOKU_LEVELS, SUDOKU_GRID_SIZES, sudokuDifficultiesFor };

export const SUDOKU_DEFAULTS: SudokuMakerSettings = {
  title: 'Sudoku',
  size: 9,
  difficulty: 'medium',
  perPage: 1,
  largePrint: false,
  pageSize: 'letter',
  answerPage: true,
  credit: null,
  seed: 2026,
};

/** Plain names for the rater's techniques. */
export const TECHNIQUE_NAMES: Record<Technique, string> = {
  hiddenSingle: 'Hidden single',
  nakedSingle: 'Naked single',
  pointing: 'Pointing pair or triple',
  boxLineReduction: 'Box-line reduction',
  nakedPair: 'Naked pair',
  hiddenPair: 'Hidden pair',
  nakedTriple: 'Naked triple',
  hiddenTriple: 'Hidden triple',
  xWing: 'X-wing',
  skyscraper: 'Skyscraper',
  twoStringKite: '2-string kite',
  swordfish: 'Swordfish',
  xyWing: 'XY-wing',
  xyzWing: 'XYZ-wing',
};

export const levelLabel = (difficulty: SudokuDifficulty): string => difficulty[0]!.toUpperCase() + difficulty.slice(1);

/** "9 × 9", "4 × 4". */
export const gridSizeLabel = (size: SudokuGridSize): string => `${size} × ${size}`;

/** The level a sheet's heading shows: "Easy" for 9 × 9, "4 × 4 · Easy" for the kids' grids. */
export const sheetLevelLabel = (difficulty: SudokuDifficulty, size: SudokuGridSize = 9): string =>
  size === 9 ? levelLabel(difficulty) : `${gridSizeLabel(size)} · ${levelLabel(difficulty)}`;

/** The level a size falls back to when the one asked for isn't offered (hard on a 4 × 4): medium. */
export const levelForSize = (difficulty: SudokuDifficulty, size: SudokuGridSize): SudokuDifficulty =>
  sudokuDifficultiesFor(size).includes(difficulty) ? difficulty : 'medium';

/** One line about a small grid's level, from its clue range: "Singles only, 8 to 10 of the 16 squares given." */
export function smallLevelDescription(difficulty: SudokuDifficulty, size: Exclude<SudokuGridSize, 9>): string {
  const rule = SMALL_SUDOKU_LEVELS[size][difficulty === 'easy' ? 'easy' : 'medium'];
  return `Singles only, ${rule.minClues} to ${rule.maxClues} of the ${size * size} squares given.`;
}

/** The techniques of a band, easiest first, in plain names. */
export const bandTechniques = (difficulty: SudokuDifficulty): string[] =>
  SUDOKU_TECHNIQUES.filter((t) => t.band === difficulty).map((t) => TECHNIQUE_NAMES[t.name]);

/** "a, b or c" (lower case after the first word of the sentence). */
function orList(items: readonly string[], conjunction: 'or' | 'and' = 'or'): string {
  const lower = items.map((s) => (/^[A-Z][a-z]/.test(s) ? s[0]!.toLowerCase() + s.slice(1) : s));
  return lower.length < 2 ? (lower[0] ?? '') : `${lower.slice(0, -1).join(', ')} ${conjunction} ${lower.at(-1)}`;
}

/**
 * A band's techniques as words for a sentence, from the rater's bands (printable page copy,
 * T20): techniqueList('expert') is "swordfish, XY-wing or XYZ-wing".
 */
export const techniqueList = (difficulty: SudokuDifficulty, conjunction: 'or' | 'and' = 'or'): string => orList(bandTechniques(difficulty), conjunction);

/** One line per level, from the rater's technique bands. */
export function levelDescription(difficulty: SudokuDifficulty): string {
  if (difficulty === 'easy') return `Singles only: every step is a ${orList(bandTechniques('easy'))}.`;
  return `Needs at least one ${orList(bandTechniques(difficulty))}.`;
}

export interface TechniqueUse {
  technique: Technique;
  name: string;
  band: SudokuDifficulty;
  /** Steps of the solve that used it. */
  steps: number;
}

/** The techniques a puzzle's solve used, in the rater's order (easiest first). */
export const techniquesUsed = (rating: SudokuRating): TechniqueUse[] =>
  SUDOKU_TECHNIQUES.filter((t) => (rating.techniques[t.name] ?? 0) > 0).map((t) => ({
    technique: t.name,
    name: TECHNIQUE_NAMES[t.name],
    band: t.band,
    steps: rating.techniques[t.name],
  }));

/** The hardest technique a puzzle needs (it sets the difficulty). */
export const hardestTechnique = (rating: SudokuRating): TechniqueUse | undefined => techniquesUsed(rating).at(-1);

/** Reads settings from a query string; unknown or invalid values fall back one by one. */
export function parseSudokuSearch(search: string): SudokuMakerSettings {
  const params = new URLSearchParams(search);
  const d = SUDOKU_DEFAULTS;
  const level = params.get('level');
  const size = Number(params.get('size'));
  const gridSize = (SUDOKU_GRID_SIZES as readonly number[]).includes(size) && /^\d$/.test(params.get('size') ?? '') ? (size as SudokuGridSize) : d.size;
  const levels = sudokuDifficultiesFor(gridSize);
  const per = Number(params.get('per'));
  const title = params.get('title');
  const page = params.get('page') ?? '';
  return {
    title: title === null ? d.title : title.slice(0, SUDOKU_LIMITS.titleMax),
    size: gridSize,
    difficulty: levels.includes(level as SudokuDifficulty) ? (level as SudokuDifficulty) : d.difficulty,
    perPage: (PER_PAGE_COUNTS as readonly number[]).includes(per) && /^\d$/.test(params.get('per') ?? '') ? (per as SudokuSheetCount) : d.perPage,
    largePrint: onOff(params.get('lp')) ?? d.largePrint,
    pageSize: isPageSize(page) ? page : d.pageSize,
    answerPage: onOff(params.get('answers')) ?? d.answerPage,
    credit: onOff(params.get('credit')),
    seed: parseSeed(params.get('seed') ?? '') ?? d.seed,
  };
}

/** The query string for the settings: what differs from the defaults, seed always. */
export function sudokuSearch(s: SudokuMakerSettings): string {
  const d = SUDOKU_DEFAULTS;
  const params = new URLSearchParams();
  if (s.title !== d.title) params.set('title', s.title);
  if (s.size !== d.size) params.set('size', String(s.size));
  if (s.difficulty !== d.difficulty) params.set('level', s.difficulty);
  if (s.perPage !== d.perPage) params.set('per', String(s.perPage));
  if (s.largePrint) params.set('lp', 'on');
  if (s.pageSize !== d.pageSize) params.set('page', s.pageSize);
  if (!s.answerPage) params.set('answers', 'off');
  if (s.credit !== null) params.set('credit', s.credit ? 'on' : 'off');
  params.set('seed', String(s.seed));
  return `?${params}`;
}

type PageSpec = Pick<SudokuMakerSettings, 'pageSize' | 'largePrint' | 'title' | 'difficulty' | 'answerPage' | 'credit'> & { size?: SudokuGridSize };

/** The fit check's answer for both pages of a sheet with `count` puzzles. */
function sheetFits(spec: PageSpec, count: SudokuSheetCount): { ok: true } | { ok: false; error: string } {
  const credit = spec.credit ?? creditDefault(spec.pageSize);
  for (const mode of spec.answerPage ? (['puzzle', 'answer'] as const) : (['puzzle'] as const)) {
    const { box } = printableLayout(spec.pageSize, { page: mode === 'answer' ? 2 : 1, credit, largePrint: spec.largePrint });
    const size = spec.size ?? 9;
    const title = printedTitle(spec.title, spec.largePrint);
    const fit = fitSudokuSheet(box, { count, mode, largePrint: spec.largePrint, size, difficultyLabel: sheetLevelLabel(spec.difficulty, size), ...(title && { title }) });
    if (!fit.ok) return fit;
  }
  return { ok: true };
}

/** The puzzles-per-page counts both pages can hold with these settings. */
export const perPageAllowed = (spec: PageSpec): SudokuSheetCount[] => PER_PAGE_COUNTS.filter((n) => sheetFits(spec, n).ok);

/** Why the count stops where it does ("Large print on 6 × 9 in fits 1 puzzle per page."), or null when all fit. */
export function perPageNote(spec: PageSpec, allowed: readonly SudokuSheetCount[]): string | null {
  if (allowed.length === PER_PAGE_COUNTS.length) return null;
  const page = `${spec.largePrint ? 'Large print on ' : ''}${pageSizeLabel(spec.pageSize)}`;
  const most = allowed.at(-1);
  if (most === undefined) return null;
  return `${page} fits up to ${most} ${most === 1 ? 'puzzle' : 'puzzles'} per page; more would take the digits under our minimum size.`;
}

/** The count to use: the one asked for, or the largest allowed below it. */
export function clampPerPage(perPage: SudokuSheetCount, allowed: readonly SudokuSheetCount[]): SudokuSheetCount {
  if (allowed.includes(perPage)) return perPage;
  return [...allowed].reverse().find((n) => n < perPage) ?? allowed[0] ?? 1;
}

/** A problem with the title on this page (too long for the heading), or null. */
export function titleProblem(spec: PageSpec): string | null {
  if (!spec.title) return null;
  const characters = characterProblem('The title', spec.title, spec.largePrint);
  if (characters) return characters;
  const fit = sheetFits({ ...spec, answerPage: true }, 1);
  return !fit.ok && fit.error.startsWith('The heading')
    ? `This title is too long for ${spec.largePrint ? `a large-print ${pageSizeLabel(spec.pageSize)}` : withArticle(pageSizeLabel(spec.pageSize))} page. Shorten it.`
    : null;
}

/**
 * The worker job's items: one per puzzle, labelled 'puzzle-1' … so each seeds itself from the
 * job seed. 9 × 9 items name only the level (as before T20b); small ones add their size, and
 * 4 × 4 ones a place in the sheet's deck (seeded "deck-<seed>", index = position), so no two
 * puzzles on a sheet share a solution.
 */
export function sudokuJobItems(
  s: Pick<SudokuMakerSettings, 'difficulty' | 'perPage'> & Partial<Pick<SudokuMakerSettings, 'size' | 'seed'>>,
): Extract<JobItem, { kind: 'sudoku' }>[] {
  const size = s.size ?? 9;
  if (size === 4 && s.seed === undefined) throw new Error('A 4 × 4 sheet needs its seed for the deck.');
  const deckSeed = size === 4 ? `deck-${s.seed}` : null;
  return Array.from({ length: s.perPage }, (_, i) => ({
    kind: 'sudoku' as const,
    label: puzzleLabel(i),
    options: {
      difficulty: s.difficulty,
      ...(size !== 9 && { size }),
      ...(deckSeed !== null && { deck: { seed: deckSeed, index: i } }),
    },
  }));
}

/** The job label (and seed name) of puzzle `index` (0-based): 'puzzle-1'. */
export const puzzleLabel = (index: number): string => `puzzle-${index + 1}`;

/** "hard-sudoku.pdf", "easy-4x4-sudoku.pdf"; with a title of its own, "class-4b-hard-sudoku.pdf". */
export function pdfFileName(title: string, difficulty: SudokuDifficulty, size: SudokuGridSize = 9): string {
  const slug = slugify(title).replace(/-?sudoku$/, '');
  return `${slug ? `${slug}-` : ''}${difficulty}-${size === 9 ? '' : `${size}x${size}-`}sudoku.pdf`;
}

/** The grid as text: a row of digits per line (9, 6 or 4), a dot for each blank, spaced. */
export function sudokuAsText(cells: readonly number[]): string[] {
  const n = Math.round(Math.sqrt(cells.length));
  return Array.from({ length: n }, (_, r) =>
    cells
      .slice(r * n, r * n + n)
      .map((d) => (d ? String(d) : '.'))
      .join(' '),
  );
}

/** One line for screen readers: how many puzzles, the level (and size, when small), and the clues of each. */
export function sheetSummary(results: readonly SudokuResult[]): string {
  const n = results.length;
  const size = results[0]?.settings.size;
  const level = results[0] ? `${levelLabel(results[0].rating.difficulty).toLowerCase()}${size ? ` ${gridSizeLabel(size)}` : ''}` : '';
  const clues = results.map((r, i) => (n > 1 ? `puzzle ${i + 1}, ${r.rating.clueCount} clues` : `${r.rating.clueCount} clues`));
  return `${n === 1 ? `One ${level} sudoku` : `${n} ${level} sudoku`}: ${clues.join('; ')}.`;
}
