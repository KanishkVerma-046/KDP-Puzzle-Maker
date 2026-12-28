import { mazeShapeProblem } from '@lib/puzzles/maze/shape';
import { SHAPE_MIN_SIZE } from '@lib/puzzles/wordsearch/shapes';
import { layoutBook, type BookIssue, type LayoutContext } from '@lib/book/layout';
import { bookLimits, type BookLimits } from '@lib/book/limits';
import type { PreflightReport } from '@lib/book/preflight';
import { BOOK_LIMITS, defaultBookSpec, defaultSection, newSectionId, type BookSpec, type MazeSectionSpec, type ScrambleSectionSpec, type SectionSpec, type SudokuLevelMix, type SudokuSectionSpec } from '@lib/book/spec';
import { formatCoverInches, formatPages, PAPERBACK_TRIMS } from '@lib/kdp';
import type { SudokuDifficulty, SudokuGridSize } from '@lib/puzzles';
import { mazePresetFor, mazeRings, type MazeAudience, type MazeDifficulty } from '@lib/puzzles/maze/presets';
import { presetSize } from '@lib/tools/maze';
import { DIFFICULTIES as SUDOKU_LEVELS } from '@lib/puzzles/sudoku/bands';
import type { PuzzleKind } from '@lib/workers/protocol';

/*
 * The book builder's pure logic (T16): the sample book a new visitor starts from, the
 * choices its fields offer (trims, sudoku mixes), element ids and which field an issue's
 * path points at, the auto-fit that keeps a book inside what fits (src/lib/book/limits.ts)
 * after a change, section edits and the words the page announces. The island
 * (src/components/tools/builder) wires these to signals and the DOM.
 */

/** The trims most puzzle books use, offered first. */
export const COMMON_TRIMS = ['8.5x11', '8x10', '6x9', '5x8'] as const;

/** Trim options: the common sizes, then every KDP size. */
export function trimOptions(): { label: string; options: { value: string; label: string }[] }[] {
  const option = (t: { id: string; label: string }) => ({ value: t.id, label: t.label });
  const common = COMMON_TRIMS.map((id) => PAPERBACK_TRIMS.trims.find((t) => t.id === id)!);
  return [
    { label: 'Common sizes', options: common.map(option) },
    { label: 'All KDP sizes', options: PAPERBACK_TRIMS.trims.filter((t) => !(COMMON_TRIMS as readonly string[]).includes(t.id)).map(option) },
  ];
}

/** The starter word lists the sample book rotates through. */
export const SAMPLE_THEMES = ['animals', 'garden', 'kitchen', 'ocean', 'sports', 'weather'] as const;

/**
 * What a new visitor starts from: a large-print book that exports with one click (tested:
 * no blocking issue, nothing for auto-fit to change). Two sections, so the builder shows a mix.
 */
export function sampleBook(): BookSpec {
  return {
    ...defaultBookSpec(),
    title: 'Large Print Puzzles',
    largePrint: true,
    solutions: { include: true, perPage: 4 },
    sections: [
      { ...defaultSection('wordsearch', 's1'), count: 40, gridSize: 13, wordsPerPuzzle: 12, words: { source: 'themes', themes: [...SAMPLE_THEMES] } },
      { ...defaultSection('sudoku', 's2'), count: 20, difficulty: { easy: 34, medium: 33, hard: 33 } },
    ],
  };
}

const TYPE_LABELS: Record<PuzzleKind, { one: string; many: string }> = {
  wordsearch: { one: 'word search', many: 'word searches' },
  sudoku: { one: 'sudoku', many: 'sudoku' },
  maze: { one: 'maze', many: 'mazes' },
  scramble: { one: 'word scramble', many: 'word scrambles' },
  fillin: { one: 'number fill-in', many: 'number fill-ins' },
  crossword: { one: 'crossword', many: 'crosswords' },
};

/** "40 word searches", "1 sudoku". */
export const puzzleCount = (type: PuzzleKind, count: number): string => `${count} ${count === 1 ? TYPE_LABELS[type].one : TYPE_LABELS[type].many}`;

/** A section card's one-line summary: "40 word searches, 2 per page". */
export const sectionSummary = (section: SectionSpec): string => `${puzzleCount(section.type, section.count)}, ${section.perPage} per page`;

/** A sudoku difficulty choice: one level, or a mix in equal parts. */
export interface SudokuChoice {
  id: string;
  label: string;
  difficulty: SudokuSectionSpec['difficulty'];
}

const levelName = (level: SudokuDifficulty) => level[0]!.toUpperCase() + level.slice(1);

export const SUDOKU_LEVEL_CHOICES: SudokuChoice[] = SUDOKU_LEVELS.map((level) => ({ id: level, label: levelName(level), difficulty: level }));
export const SUDOKU_MIX_CHOICES: SudokuChoice[] = [
  { id: 'easy-medium', label: 'Easy and medium, equal parts', difficulty: { easy: 50, medium: 50 } },
  { id: 'easy-hard', label: 'Easy to hard, equal parts', difficulty: { easy: 34, medium: 33, hard: 33 } },
  { id: 'medium-expert', label: 'Medium to expert, equal parts', difficulty: { medium: 34, hard: 33, expert: 33 } },
  { id: 'easy-expert', label: 'Easy to expert, equal parts', difficulty: { easy: 25, medium: 25, hard: 25, expert: 25 } },
];
/** The choice id of a mix that matches no preset (from a settings file). */
export const CUSTOM_MIX = 'custom';

/** The difficulty choices a grid size offers (T20b): 6 × 6 and 4 × 4 come in easy and medium, so one mix. */
export function sudokuChoicesFor(size: SudokuGridSize): { levels: SudokuChoice[]; mixes: SudokuChoice[] } {
  if (size === 9) return { levels: SUDOKU_LEVEL_CHOICES, mixes: SUDOKU_MIX_CHOICES };
  return { levels: SUDOKU_LEVEL_CHOICES.filter((c) => c.id === 'easy' || c.id === 'medium'), mixes: SUDOKU_MIX_CHOICES.filter((c) => c.id === 'easy-medium') };
}

/**
 * A section's difficulty on a new grid size: unchanged on 9 × 9 or when the size offers it;
 * otherwise only easy and medium remain (half each when both were in it), or medium.
 */
export function sudokuDifficultyForSize(difficulty: SudokuSectionSpec['difficulty'], size: SudokuGridSize): SudokuSectionSpec['difficulty'] {
  if (size === 9) return difficulty;
  if (typeof difficulty === 'string') return difficulty === 'easy' || difficulty === 'medium' ? difficulty : 'medium';
  const hasEasy = (difficulty.easy ?? 0) > 0;
  const hasMedium = (difficulty.medium ?? 0) > 0;
  const onlySmall = Object.keys(difficulty).every((l) => l === 'easy' || l === 'medium');
  if (onlySmall) return difficulty;
  if (hasEasy && hasMedium) return { easy: 50, medium: 50 };
  return hasEasy ? 'easy' : 'medium';
}

/** The most puzzles a sudoku section of this size may hold: 288 for 4 × 4 (one per grid), else the book limit. */
export const sudokuCountMax = (size: SudokuGridSize): number => (size === 4 ? BOOK_LIMITS.fourByFourPuzzles : BOOK_LIMITS.puzzlesPerSection);

const sameMix = (a: SudokuLevelMix, b: SudokuLevelMix) => SUDOKU_LEVELS.every((l) => (a[l] ?? 0) === (b[l] ?? 0));

/** The choice a difficulty matches: a level's id, a preset mix's id, or CUSTOM_MIX. */
export function sudokuChoiceId(difficulty: SudokuSectionSpec['difficulty']): string {
  if (typeof difficulty === 'string') return difficulty;
  return SUDOKU_MIX_CHOICES.find((c) => typeof c.difficulty !== 'string' && sameMix(c.difficulty, difficulty))?.id ?? CUSTOM_MIX;
}

/** The note under a word scramble section's words per puzzle: what limits it, the list or the page. */
export function scrambleWordsHint(section: ScrambleSectionSpec, most: number | null, where: string): string | undefined {
  if (most === null) return `These words don’t fit ${where} at ${section.perPage} a page.`;
  if (most >= BOOK_LIMITS.scrambleWords.max) return undefined;
  if (section.words.source === 'custom' && most === section.words.list.length) return `Up to ${most}: your list has ${most} words.`;
  return `Up to ${most} fit ${where} at ${section.perPage} a page.`;
}

/** "Your mix: 60% easy, 40% hard". */
export const customMixLabel = (mix: SudokuLevelMix): string =>
  `Your mix: ${SUDOKU_LEVELS.filter((l) => (mix[l] ?? 0) > 0)
    .map((l) => `${mix[l]}% ${l}`)
    .join(', ')}`;

/*
 * Element ids. Every field has one, so an issue's path can point at it (`fieldForPath`)
 * and "Fix the first issue" can move focus there.
 */
const kebab = (key: string) => key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`).replace(/\./g, '-');
export const builderId = (key: string): string => `builder-${kebab(key)}`;
/** A section card (its heading), or one of its fields: `sectionId('s2', 'gridSize')`. */
export const sectionId = (id: string, key?: string): string => `builder-${id}${key ? `-${kebab(key)}` : ''}`;
/** Each part's heading. */
export const PART_IDS = { book: 'builder-book', sections: 'builder-sections', front: 'builder-front', review: 'builder-review' } as const;

/** Book-level paths whose field id isn't simply builderId(path). */
const BOOK_FIELDS: Record<string, string> = {
  sections: PART_IDS.sections,
  specVersion: PART_IDS.review,
  bleed: PART_IDS.review,
  margins: PART_IDS.review,
  pageNumbers: builderId('pageNumbers.show'),
  frontMatter: PART_IDS.front,
  solutions: builderId('solutions.include'),
};
/** Section paths: the key after `sections[i].`, and the field it points at. */
const SECTION_FIELDS: Record<string, string> = {
  words: 'words',
  'words.themes': 'words',
  'words.list': 'words',
};

/** The id of the field (or section card, or part) an issue's path points at; null for a path the builder doesn't know. */
export function fieldForPath(path: string, spec: BookSpec): string | null {
  const section = /^sections\[(\d+)\](?:\.(.+))?$/.exec(path);
  if (section) {
    const s = spec.sections[Number(section[1])];
    if (!s) return PART_IDS.sections;
    const key = section[2];
    if (!key || key === 'id' || key === 'variant' || key === 'type') return sectionId(s.id);
    return sectionId(s.id, SECTION_FIELDS[key] ?? key.split('.')[0]!);
  }
  if (path in BOOK_FIELDS) return BOOK_FIELDS[path]!;
  return path ? builderId(path) : null;
}

/** Where each issue shows besides the review: by field id; issues without a field stay in the review only. */
export function issuesByField(issues: readonly BookIssue[], spec: BookSpec): Map<string, BookIssue[]> {
  const byField = new Map<string, BookIssue[]>();
  for (const issue of issues) {
    const field = issue.path !== undefined ? fieldForPath(issue.path, spec) : issue.section !== undefined && spec.sections[issue.section] ? sectionId(spec.sections[issue.section]!.id) : null;
    if (field === null) continue;
    byField.set(field, [...(byField.get(field) ?? []), issue]);
  }
  return byField;
}

/** Where "Go to the issue" sends focus: the issue's field, or the review. */
export const issueTarget = (issue: BookIssue, spec: BookSpec): string =>
  (issue.path !== undefined && fieldForPath(issue.path, spec)) || (issue.section !== undefined && spec.sections[issue.section] ? sectionId(spec.sections[issue.section]!.id) : PART_IDS.review);

const withSection = (spec: BookSpec, index: number, section: SectionSpec): BookSpec => ({ ...spec, sections: spec.sections.map((s, i) => (i === index ? section : s)) });

/** The largest allowed value at or below `value`, else the smallest allowed. */
function clampDown(value: number, allowed: readonly number[]): number {
  return [...allowed].reverse().find((n) => n <= value) ?? allowed[0]!;
}

/**
 * Brings settings a change left outside what fits back inside it: puzzles per page, grid
 * and maze sizes, solutions per page, each to the nearest value that fits (smaller first).
 * Returns the new spec and a sentence per change, for the page to announce. Run it after
 * a change, never on a value the visitor just chose from what was offered.
 */
export function autoFit(spec: BookSpec, limits: BookLimits): { spec: BookSpec; changes: string[] } {
  if (limits.unknown) return { spec, changes: [] };
  const changes: string[] = [];
  let next = spec;
  spec.sections.forEach((section, i) => {
    const limit = limits.sections[i];
    if (!limit) return;
    const name = `Section ${i + 1} (${section.title || TYPE_LABELS[section.type].one})`;
    let s = section;
    // Hexagons and rings never change the count or the size by themselves: the layout says what to change.
    if (s.type === 'maze' && s.cellStyle) return;
    if (limit.perPage.length > 0 && !limit.perPage.includes(s.perPage)) {
      s = { ...s, perPage: clampDown(s.perPage, limit.perPage) as SectionSpec['perPage'] };
      changes.push(`${name}: ${s.perPage} per page, the most that fit.`);
    } else if (s.type === 'scramble' && limit.maxWords !== null && s.wordsPerPuzzle > limit.maxWords) {
      s = { ...s, wordsPerPuzzle: limit.maxWords };
      changes.push(`${name}: words per puzzle set to ${limit.maxWords}, the most that fit.`);
    } else if (s.type === 'fillin' && limit.fillinSizes && limit.fillinSizes.length > 0 && !limit.fillinSizes.includes(s.size)) {
      s = { ...s, size: clampDown(s.size, limit.fillinSizes) as typeof s.size };
      changes.push(`${name}: grid set to ${s.size} × ${s.size}, the largest that fits.`);
    } else if (s.type === 'wordsearch' && limit.maxGrid !== null && s.gridSize > limit.maxGrid && limit.maxGrid >= (s.shape ? SHAPE_MIN_SIZE[s.shape] : 0)) {
      s = { ...s, gridSize: limit.maxGrid };
      changes.push(`${name}: grid set to ${limit.maxGrid} × ${limit.maxGrid}, the largest that fits.`);
    } else if (s.type === 'maze' && limit.maxMaze !== null && (s.size.cols > limit.maxMaze.cols || s.size.rows > limit.maxMaze.rows)) {
      const size = { cols: Math.min(s.size.cols, limit.maxMaze.cols), rows: Math.min(s.size.rows, limit.maxMaze.rows) };
      // A size the section's shape can't take is left as chosen: the layout says what to change.
      if (!s.shape || !mazeShapeProblem(s.shape, size.cols, size.rows)) {
        s = { ...s, size };
        changes.push(`${name}: maze size set to ${size.cols} × ${size.rows}, the largest that fits.`);
      }
    }
    if (s !== section) next = withSection(next, i, s);
  });
  const { solutions } = next;
  if (solutions.include && limits.solutionsPerPage.length > 0 && !limits.solutionsPerPage.includes(solutions.perPage)) {
    const perPage = clampDown(solutions.perPage, limits.solutionsPerPage);
    next = { ...next, solutions: { ...solutions, perPage } };
    changes.push(`Solutions: ${perPage} per page, the most that fit.`);
  }
  return { spec: next, changes };
}

/** The book with a new section of `type` at the end (its defaults; auto-fit brings them inside what fits). */
export function addSection(spec: BookSpec, type: PuzzleKind): BookSpec {
  return { ...spec, sections: [...spec.sections, defaultSection(type, newSectionId(spec.sections))] };
}

/** The book with section `id` moved one place up (-1) or down (1). */
export function moveSection(spec: BookSpec, id: string, delta: -1 | 1): BookSpec {
  const from = spec.sections.findIndex((s) => s.id === id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= spec.sections.length) return spec;
  const sections = [...spec.sections];
  [sections[from], sections[to]] = [sections[to]!, sections[from]!];
  return { ...spec, sections };
}

/** "New puzzles for this section": the next variant, so only this section's seeds change. */
export const rerollSection = (spec: BookSpec, id: string): BookSpec => ({ ...spec, sections: spec.sections.map((s) => (s.id === id ? { ...s, variant: s.variant + 1 } : s)) });

/** What the page count's live region says: "124 pages, spine 0.28 in. 2 issues to fix." */
export function bookAnnouncement(report: PreflightReport): string {
  const pages = formatPages(report.pages.total);
  const spine = report.spine ? `, spine ${formatCoverInches(report.spine.width)}` : '';
  const blocking = report.issues.blocking.length;
  const issues = blocking === 0 ? 'Ready to export.' : `${blocking} ${blocking === 1 ? 'issue' : 'issues'} to fix.`;
  return `${pages}${spine}. ${issues}`;
}

/** "large-print-puzzles-8.5x11-settings.json": the PDF's name, as a settings file. */
export const settingsFileName = (pdfName: string): string => `${pdfName.replace(/\.pdf$/, '')}-settings.json`;

/**
 * What a maze section's new audience or level brings: the preset's paths, Finish and size (or
 * rings), within the room the section has with them, not with what is being left.
 */
export function mazeLevelPatch(spec: BookSpec, index: number, audience: MazeAudience, difficulty: MazeDifficulty, context: LayoutContext = {}): Partial<MazeSectionSpec> {
  const { algorithm, endpoints } = mazePresetFor(audience, difficulty);
  const chosen = { audience, difficulty, algorithm, endpoints };
  const { cellStyle, rings: _, ...square } = spec.sections[index] as MazeSectionSpec;
  const room = (section: MazeSectionSpec) => {
    const next = { ...spec, sections: spec.sections.map((s, i) => (i === index ? section : s)) };
    return bookLimits(layoutBook(next, context), context).sections[index]!.maxMaze;
  };
  if (cellStyle !== 'circle') return { ...chosen, size: presetSize(audience, difficulty, room({ ...square, ...chosen, ...(cellStyle && { cellStyle }) })) };
  // A circular maze's room is in rings; the squares' size waits, within what squares could be.
  const rings = mazeRings[audience][difficulty];
  const most = room({ ...square, ...chosen, cellStyle, rings })?.rows ?? rings;
  return { ...chosen, size: presetSize(audience, difficulty, room({ ...square, ...chosen })), rings: Math.min(rings, most) };
}
