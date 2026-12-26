import { createHash } from 'node:crypto';
import { findOccurrences } from '@lib/puzzles/wordsearch/scan';
import { describe, expect, it } from 'vitest';
import { allNavLinks, isLive } from '@config/nav';
import { site } from '@config/site';
import { inToPt } from '@lib/kdp';
import {
  createDocument,
  fitMaze,
  JUMBO_PRINT,
  LARGE_PRINT_MIN_FONT_PT,
  mazeDrawing,
  mazeSpec,
  printableLayout,
  renderPrintablePack,
  SUDOKU_STYLES,
  type DrawnElement,
  type PackPage,
} from '@lib/pdf';
import { elementProblems, inspectPdf, loadFontBytes, pdfProblems } from '@lib/pdf/__tests__/harness';
import { verifyMaze, verifySudoku, verifyWordSearch, type MazeResult } from '@lib/puzzles';
import { runJobNow } from '@lib/workers/run-now';
import { MAZE_MIN_CELL_IN } from '@lib/puzzles/maze/presets';
import { toWallSegments } from '@lib/puzzles/maze/segments';
import { wordSearchPresets } from '@lib/puzzles/wordsearch/presets';
import { sheetLevelLabel } from '@lib/tools/sudoku';
import { wordSearchPage } from '@lib/tools/wordsearch-page';
import { loadWordLists } from '@lib/wordlists/catalog';
import { printableFiles, ttfGlyphs } from './build';
import { printableSets } from './catalog';
import { printableContent, printableJobItems, printablePackOptions, printablePdf, printableSetFonts, type PrintableContent } from './generate';
import { PIN_MAX_BYTES, PIN_SIZE } from './pin';
import { pageSvg } from './preview';
import {
  bySetOrder,
  difficultyLabel,
  mazeRunLabel,
  mazeRunOf,
  orderClashes,
  printablePageCount,
  printablePdfPath,
  printableSetProblems,
  sudokuLevelOf,
  sudokuSizeOf,
  PRINTABLE_PAGE_SIZES,
  type MazeSet,
  type PrintableSet,
  type SudokuSet,
  type WordSearchSet,
  wordLetters,
} from './sets';

const fonts = loadFontBytes();
const lists = new Map(loadWordLists().map((l) => [l.id, l]));
const counts = new Map([...lists].map(([id, l]) => [id, l.words.length]));
const letters = new Map([...lists].map(([id, l]) => [id, l.words.map(wordLetters)]));
const sets = printableSets();
const wordSearchSets = sets.filter((s): s is WordSearchSet => s.type === 'wordsearch');
const sudokuSets = sets.filter((s): s is SudokuSet => s.type === 'sudoku');
const mazeSets = sets.filter((s): s is MazeSet => s.type === 'maze');
const onPage = (page: string) => sets.filter((s) => s.page === page);

/*
 * Each set's puzzles, made once for the whole file: the goldens below pin them to their
 * seeds, so the other tests share one copy instead of regenerating (which slowed the full
 * suite enough to time out unrelated PDF tests).
 */
const made = new Map<string, Promise<PrintableContent>>();
const contentOf = (set: PrintableSet): Promise<PrintableContent> => {
  let content = made.get(set.id);
  if (!content) made.set(set.id, (content = printableContent(set, lists)));
  return content;
};

const good: WordSearchSet = {
  id: 'test-set',
  page: '/christmas-word-search',
  order: 1,
  type: 'wordsearch',
  title: 'Test set',
  puzzleTitle: 'Test',
  description: 'A test set.',
  audience: 'Kids',
  difficulty: 'easy',
  gridSize: 12,
  wordsPerPuzzle: 10,
  wordLists: ['animals'],
  puzzles: 1,
  perPage: 1,
  answers: 'pages',
  largePrint: false,
  seed: 1,
  date: '2026-11-04',
  pageSizes: ['letter', 'a4'],
};

const goodSudoku: SudokuSet = {
  id: 'test-set',
  page: '/printable-sudoku',
  order: 1,
  type: 'sudoku',
  title: 'Test set',
  puzzleTitle: 'Sudoku',
  description: 'A test set.',
  audience: 'All',
  difficulty: ['easy', 'hard'],
  puzzles: 8,
  perPage: 4,
  largePrint: false,
  seed: 1,
  date: '2026-11-05',
  pageSizes: ['letter'],
};

/** Single capital letters drawn on a page, in drawing order: the grid's letters. */
const gridLetters = (texts: readonly DrawnElement[]) => texts.filter((e) => e.kind === 'text' && /^[A-Z]$/.test(e.text)).map((e) => (e.kind === 'text' ? e.text : ''));
/** Digits drawn on a page, in drawing order: each grid's cells, row by row. */
const gridDigits = (elements: readonly DrawnElement[]) => elements.flatMap((e) => (e.kind === 'text' && /^[1-9]$/.test(e.text) ? [Number(e.text)] : []));
const strokes = (elements: readonly DrawnElement[]) => elements.filter((e) => e.kind === 'path').map((e) => e.bbox);
/** "Puzzle N" labels and numbered headings ("Puzzle 3: Sudoku · Easy", "Solution 3: …"). */
const labels = (elements: readonly DrawnElement[]) => elements.flatMap((e) => (e.kind === 'text' && /^(Puzzle|Solution) \d+/.test(e.text) ? [e.text] : []));

describe('printableSetProblems', () => {
  it('accepts well-formed sets of every type', () => {
    expect(printableSetProblems(good, 'test-set', counts)).toEqual([]);
    expect(printableSetProblems(goodSudoku, 'test-set', counts)).toEqual([]);
    const blank = { ...goodSudoku, type: 'sudoku-blank', difficulty: undefined, seed: undefined, perPage: 6, puzzles: 12 };
    expect(printableSetProblems(blank, 'test-set', counts)).toEqual([]);
  });

  it('names every problem', () => {
    const problems = printableSetProblems(
      { ...good, id: 'x', type: 'crossword', gridSize: 30, wordLists: ['nope'], wordsPerPuzzle: 30, puzzles: 0, perPage: 2, answers: 12, seed: -1, date: '4 Nov', pageSizes: ['letter', 'letter'] },
      'test-set',
      counts,
    );
    expect(problems).toEqual([
      'id "x" does not match the file name "test-set.json"',
      'type must be "wordsearch", "sudoku", "sudoku-blank", "maze", got "crossword"',
      'puzzles must be a whole number from 1 to 50',
      'date must be a day as YYYY-MM-DD',
      'pageSizes must list letter and/or a4, each once',
    ]);
    expect(
      printableSetProblems({ ...good, gridSize: 30, wordLists: ['nope', 'christmas-kids'], wordsPerPuzzle: 30, perPage: 2, answers: 12, seed: -1 }, 'test-set', counts),
    ).toEqual([
      'gridSize must be a whole number from 10 to 25 (from 8 for jumbo sets)',
      'word list "nope" doesn\'t exist (data/wordlists/nope.json)',
      'word list "christmas-kids" has 26 words, fewer than wordsPerPuzzle (30)',
      'perPage must be 1: a word search takes a whole page',
      'answers must be "pages" or answers per page, 1 to 9',
      'seed must be a whole number from 0 to 4294967295',
    ]);
    expect(printableSetProblems({ ...goodSudoku, perPage: 5, difficulty: ['easy', 'easy'] }, 'test-set', counts)).toEqual([
      'perPage must be 1, 2, 3, 4, 6, got "5"',
      'difficulty must be easy, medium, hard or expert, or a list of different ones',
    ]);
    expect(printableSetProblems({ ...goodSudoku, puzzles: 6, difficulty: ['easy', 'medium', 'hard', 'expert'] }, 'test-set', counts)).toEqual([
      'puzzles (6) must fill whole sheets of 4',
      'puzzles (6) must split evenly between the 4 levels',
    ]);
    expect(printableSetProblems({ ...goodSudoku, type: 'sudoku-blank', perPage: 3 }, 'test-set', counts)).toEqual(['perPage must be 1, 2, 4, 6, got "3"']);
    expect(printableSetProblems({ ...good, order: undefined }, 'test-set', counts)).toEqual(['order must be a whole number from 1 to 99']);
    expect(printableSetProblems({ ...good, order: 0 }, 'test-set', counts)).toEqual(['order must be a whole number from 1 to 99']);
  });

  it('gives each set on a page its own card position, and sorts by page, then order', () => {
    const a = { id: 'a', page: '/x', order: 2 };
    const b = { id: 'b', page: '/x', order: 1 };
    const c = { id: 'c', page: '/w', order: 2 };
    expect(orderClashes([a, b, c])).toEqual([]);
    expect(orderClashes([a, b, c, { id: 'd', page: '/x', order: 2 }])).toEqual(['/x: order 2 is used by a and d']);
    expect([a, b, c].sort(bySetOrder).map((s) => s.id)).toEqual(['c', 'b', 'a']);
  });

  it('checks jumbo print and that every word fits the grid (T21)', () => {
    expect(printableSetProblems({ ...good, largePrint: true, jumbo: true }, 'test-set', counts)).toEqual([]);
    expect(printableSetProblems({ ...good, jumbo: 'yes' }, 'test-set', counts)).toEqual(['jumbo must be true or false']);
    expect(printableSetProblems({ ...good, jumbo: true, answers: 4 }, 'test-set', counts)).toEqual([
      'jumbo needs largePrint: true',
      'jumbo needs answers: "pages" (an answer key’s thumbnails are smaller)',
    ]);
    expect(printableSetProblems({ ...good, gridSize: 10, wordLists: ['garden'] }, 'test-set', counts, letters)).toEqual([
      'word list "garden" has words of 11 letters, too long for a 10 × 10 grid',
    ]);
  });

  it('allows grids under 10 for jumbo sets only, and maxLetters keeps their words short', () => {
    const jumbo = { ...good, largePrint: true, jumbo: true, gridSize: 8, wordsPerPuzzle: 6, wordLists: ['kitchen'] };
    expect(printableSetProblems({ ...good, gridSize: 8 }, 'test-set', counts)).toEqual(['gridSize must be a whole number from 10 to 25 (from 8 for jumbo sets)']);
    expect(printableSetProblems({ ...jumbo, gridSize: 7 }, 'test-set', counts)).toEqual(['gridSize must be a whole number from 8 to 25']);
    // "Rolling Pin" (10 letters) can't go in an 8 × 8 grid; maxLetters 6 leaves it out.
    expect(printableSetProblems(jumbo, 'test-set', counts, letters)).toEqual(['word list "kitchen" has words of 10 letters, too long for an 8 × 8 grid']);
    expect(printableSetProblems({ ...jumbo, maxLetters: 6 }, 'test-set', counts, letters)).toEqual([]);
    expect(printableSetProblems({ ...jumbo, maxLetters: 4 }, 'test-set', counts, letters)).toEqual(['word list "kitchen" has 5 words of at most 4 letters, fewer than wordsPerPuzzle (6)']);
    expect(printableSetProblems({ ...jumbo, maxLetters: 1 }, 'test-set', counts, letters)).toEqual([
      'maxLetters must be a whole number from 2 to 25',
      'word list "kitchen" has words of 10 letters, too long for an 8 × 8 grid',
    ]);
  });

  it('checks maze sets: kinds in even runs, one kind of sheet, sizes, squares and the sheet counts (T22)', () => {
    const run = { squares: 'kids', difficulty: 'easy', cols: 8, rows: 10, algorithm: 'backtracker', endpoints: 'corners' } as const;
    const maze: MazeSet = { ...goodSudoku, type: 'maze', page: '/printable-mazes', puzzleTitle: 'Maze', puzzles: 4, perPage: 2, mazes: [run, { ...run, algorithm: 'wilson' }] };
    expect(printableSetProblems(maze, 'test-set', counts)).toEqual([]);
    expect(printableSetProblems({ ...maze, perPage: 3 }, 'test-set', counts)).toEqual(['perPage must be 1, 2, 4, 6, got "3"']);
    expect(printableSetProblems({ ...maze, puzzles: 3, perPage: 1 }, 'test-set', counts)).toEqual(['puzzles (3) must split evenly between the 2 kinds of maze']);
    expect(printableSetProblems({ ...maze, largePrint: true }, 'test-set', counts)).toEqual(['largePrint must be false: maze printables use the standard labels']);
    expect(printableSetProblems({ ...maze, mazes: [] }, 'test-set', counts)).toEqual(['mazes must list one or more kinds of maze']);
    expect(printableSetProblems({ ...maze, mazes: [{ ...run, squares: 'teens', cols: 4, algorithm: 'kruskal', endpoints: 'middle', difficulty: 'expert' }] }, 'test-set', counts)).toEqual([
      'mazes[0].squares must be "kids" or "adults"',
      'mazes[0].difficulty must be easy, medium or hard',
      'mazes[0].cols must be a whole number from 5 to 100',
      'mazes[0].algorithm must be backtracker, wilson, prim',
      'mazes[0].endpoints must be corners or farthest',
    ]);
    // Two mazes on one sheet must share size, squares, level and endpoints.
    expect(printableSetProblems({ ...maze, puzzles: 2, mazes: [run, { ...run, cols: 9 }] }, 'test-set', counts)).toEqual([
      'sheet 1 mixes mazes of different squares, levels, sizes or endpoints',
    ]);
    expect(printableSetProblems({ ...maze, perPage: 1, mazes: [run, { ...run, cols: 9 }] }, 'test-set', counts)).toEqual([]);
    expect(Array.from({ length: 4 }, (_, i) => mazeRunOf(maze, i).algorithm)).toEqual(['backtracker', 'backtracker', 'wilson', 'wilson']);
    expect(difficultyLabel({ ...maze, mazes: [run, { ...run, difficulty: 'hard' }] })).toBe('Easy and hard');
    // A run's own label replaces its level word, and splits sheets like a level does.
    expect(difficultyLabel({ ...maze, mazes: [{ ...run, label: 'Quick' }] })).toBe('Quick');
    expect(difficultyLabel({ ...maze, mazes: [run, { ...run, difficulty: 'hard', label: 'Marathon' }] })).toBe('Easy and marathon');
    expect(printableSetProblems({ ...maze, mazes: [{ ...run, label: '' }] }, 'test-set', counts)).toEqual(['mazes[0].label must be text of 1 to 20 characters']);
    expect(printableSetProblems({ ...maze, puzzles: 2, mazes: [run, { ...run, label: 'Quick' }] }, 'test-set', counts)).toEqual([
      'sheet 1 mixes mazes of different squares, levels, sizes or endpoints',
    ]);
  });

  it('runs the levels in even blocks and names them in order', () => {
    expect(Array.from({ length: 8 }, (_, i) => sudokuLevelOf(goodSudoku, i))).toEqual(['easy', 'easy', 'easy', 'easy', 'hard', 'hard', 'hard', 'hard']);
    expect(difficultyLabel(goodSudoku)).toBe('Easy and hard');
    expect(difficultyLabel({ ...goodSudoku, difficulty: ['easy', 'medium', 'hard'] })).toBe('Easy, medium and hard');
    expect(difficultyLabel(good)).toBe('Easy');
  });
});

describe('the printable sets', () => {
  it('are valid, offered on a live page each, in Letter and A4', () => {
    expect(sets.length).toBe(69);
    const live = new Set(allNavLinks.filter(isLive).map((l) => l.href));
    for (const set of sets) {
      expect(live.has(set.page), set.id).toBe(true);
      expect(set.pageSizes, set.id).toEqual([...PRINTABLE_PAGE_SIZES]);
    }
  });

  it('give every holiday page kids, adults and hard sets and a pack, and Christmas, Valentine’s, St. Patrick’s and Easter a large-print one', () => {
    for (const page of ['/christmas-word-search', '/thanksgiving-word-search', '/valentines-word-search', '/st-patricks-word-search', '/easter-word-search']) {
      const ids = onPage(page).map((s) => s.id.replace(/^.*-word-search-/, '').replace(/-v2$/, ''));
      expect(ids).toEqual(expect.arrayContaining(['kids', 'adults', 'hard', 'pack']));
    }
    expect(onPage('/christmas-word-search').find((s) => s.largePrint)).toBeDefined();
    expect(onPage('/valentines-word-search').find((s) => s.largePrint)).toBeDefined();
    expect(onPage('/st-patricks-word-search').find((s) => s.largePrint)).toBeDefined();
    expect(sets.find((s) => s.id === 'st-patricks-word-search-pack')!.puzzles).toBe(10);
    expect(onPage('/easter-word-search').find((s) => s.largePrint)).toBeDefined();
    expect(sets.find((s) => s.id === 'easter-word-search-pack')!.puzzles).toBe(10);
    expect(sets.find((s) => s.id === 'christmas-word-search-pack-v2')!.puzzles).toBe(10);
    expect(sets.find((s) => s.id === 'valentines-word-search-pack')!.puzzles).toBe(10);
    expect(sets.find((s) => s.id === 'thanksgiving-word-search-pack-v2')!.puzzles).toBe(6);
  });

  it('read across and down only for kids, every direction when hard', () => {
    for (const set of wordSearchSets) {
      if (set.audience === 'Kids') expect(wordSearchPresets[set.difficulty].directions, set.id).toEqual(['E', 'S']);
      if (set.difficulty === 'hard') {
        expect(wordSearchPresets.hard.directions).toHaveLength(8);
        expect(set.gridSize, set.id).toBeGreaterThanOrEqual(18);
      }
    }
  });

  it('really use all eight directions on the Valentine hard puzzle, and spell none of the strings seen in review (R01)', async () => {
    // Seeds were chosen for this; the blocklist does not hold these strings.
    for (const set of onPage('/valentines-word-search') as WordSearchSet[]) {
      const content = await contentOf(set);
      if (content.type !== 'wordsearch') throw new Error('unreachable');
      for (const [i, { result }] of content.puzzles.entries()) {
        for (const word of ['COK', 'DIK', 'HORE', 'PEDO', 'KLAN', 'SHYT', 'PUSY']) {
          // A listed word may hold one (none does today); filler and crossings may not spell it.
          const spelt = findOccurrences(result.grid, word).filter(
            (o) => !result.placements.some((p) => o.cells.every((c) => p.cells.some((d) => d.row === c.row && d.col === c.col))),
          );
          expect(spelt, `${set.id} puzzle ${i + 1} ${word}`).toEqual([]);
        }
      }
      if (set.difficulty === 'hard') {
        expect(new Set(content.puzzles[0]!.result.placements.map((p) => p.direction)).size, set.id).toBe(8);
      }
    }
  });

  it('really use all eight directions on the St. Patrick’s hard puzzle, and spell none of the strings seen in review (R02)', async () => {
    // Seeds were chosen for this; the blocklist does not hold these strings.
    for (const set of onPage('/st-patricks-word-search') as WordSearchSet[]) {
      const content = await contentOf(set);
      if (content.type !== 'wordsearch') throw new Error('unreachable');
      for (const [i, { result }] of content.puzzles.entries()) {
        for (const word of ['COK', 'DIK', 'HORE', 'PEDO', 'KLAN', 'SHYT', 'PUSY', 'BEER', 'WINE', 'RUM', 'PUB', 'MICK', 'PADDY', 'TAIG']) {
          // A listed word may hold one (none does today); filler and crossings may not spell it.
          const spelt = findOccurrences(result.grid, word).filter(
            (o) => !result.placements.some((p) => o.cells.every((c) => p.cells.some((d) => d.row === c.row && d.col === c.col))),
          );
          expect(spelt, `${set.id} puzzle ${i + 1} ${word}`).toEqual([]);
        }
      }
      const directions = new Set(content.puzzles[0]!.result.placements.map((p) => p.direction));
      if (set.difficulty === 'hard') expect(directions.size, set.id).toBe(8);
      // The adults' card says words run on both slants.
      if (set.audience === 'Adults' && set.difficulty === 'medium') expect([...directions]).toEqual(expect.arrayContaining(['NE', 'SE']));
    }
  });

  it('really use all eight directions on the Easter hard puzzle, and spell no offensive string outside a listed word (R03)', async () => {
    // Seeds were chosen for this; the blocklist does not hold all of these strings.
    const strings = 'COK DIK HORE PEDO KLAN SHYT PUSY NIG THOT VAG TARD HOE CNT FUK FUC FAG CUM SHIT SLUT PISS KKK RAPE NAZI HELL HATE KILL SEX ASS TIT DAMN CUNT DICK COCK'.split(' ');
    for (const set of onPage('/easter-word-search') as WordSearchSet[]) {
      const content = await contentOf(set);
      if (content.type !== 'wordsearch') throw new Error('unreachable');
      for (const [i, { result }] of content.puzzles.entries()) {
        for (const word of strings) {
          // Allowed only when every cell belongs to one listed word.
          const spelt = findOccurrences(result.grid, word).filter(
            (o) => !result.placements.some((p) => o.cells.every((c) => p.cells.some((d) => d.row === c.row && d.col === c.col))),
          );
          expect(spelt, `${set.id} puzzle ${i + 1} ${word}`).toEqual([]);
        }
      }
      const directions = new Set(content.puzzles[0]!.result.placements.map((p) => p.direction));
      if (set.difficulty === 'hard') expect(directions.size, set.id).toBe(8);
      // The adults' card says words run on both slants.
      if (set.audience === 'Adults' && set.difficulty === 'medium') expect([...directions]).toEqual(expect.arrayContaining(['NE', 'SE']));
    }
  });

  it('give the large print page easy, medium, jumbo and themed singles and a 12-puzzle pack, all large print with full answer pages (T21)', () => {
    const page = onPage('/large-print-word-search') as WordSearchSet[];
    const byId = (suffix: string) => page.find((s) => s.id.replace(/-v2$/, '') === `large-print-word-search-${suffix}`)!;
    for (const set of page) {
      expect(set, set.id).toMatchObject({ type: 'wordsearch', largePrint: true, perPage: 1, answers: 'pages' });
    }
    const easy = byId('easy');
    expect(easy.difficulty).toBe('easy');
    expect(easy.gridSize).toBeGreaterThanOrEqual(10);
    expect(easy.gridSize).toBeLessThanOrEqual(12);
    const medium = byId('medium');
    expect(medium.difficulty).toBe('medium');
    expect(wordSearchPresets.medium.directions).toEqual(expect.arrayContaining(['SE', 'NE']));
    expect(medium.gridSize).toBeGreaterThanOrEqual(13);
    expect(medium.gridSize).toBeLessThanOrEqual(15);
    expect(byId('jumbo')).toMatchObject({ jumbo: true, gridSize: 8, difficulty: 'easy', maxLetters: 6 });
    expect(byId('jumbo').wordsPerPuzzle).toBeLessThan(easy.wordsPerPuzzle);
    expect(wordSearchPresets.easy.directions).toEqual(['E', 'S']);
    for (const theme of ['nostalgia', 'birds', 'garden', 'travel', 'music']) {
      expect(byId(theme), theme).toMatchObject({ puzzles: 1, wordLists: [theme] });
    }
    const pack = byId('pack');
    expect(pack.puzzles).toBe(12);
    expect(new Set(pack.wordLists).size).toBeGreaterThan(1);
  });

  it('give each sudoku level page one, 4 and 6 per page and a 24-puzzle pack, 4 per page (T20)', () => {
    for (const level of ['easy', 'medium', 'hard'] as const) {
      const page = onPage(`/printable-sudoku/${level}`) as SudokuSet[];
      const shape = (s: SudokuSet) => `${s.puzzles}/${s.perPage}`;
      expect(page.map(shape), level).toEqual(expect.arrayContaining(['4/1', '4/4', '6/6', '24/4']));
      for (const set of page) {
        const levels = Array.isArray(set.difficulty) ? set.difficulty : [set.difficulty];
        expect(levels.every((l) => (level === 'hard' ? l === 'hard' || l === 'expert' : l === level)), set.id).toBe(true);
      }
    }
    // Expert puzzles live on the hard page.
    const hard = onPage('/printable-sudoku/hard') as SudokuSet[];
    expect(hard.filter((s) => difficultyLabel(s)!.includes('xpert')).length).toBeGreaterThanOrEqual(2);
  });

  it('give the hub a sampler of three levels on one sheet, a mixed 4-per-page pack and a large print set (T20)', () => {
    const hub = onPage('/printable-sudoku') as SudokuSet[];
    const sampler = hub.find((s) => s.perPage === 3)!;
    expect(sampler).toMatchObject({ puzzles: 3, difficulty: ['easy', 'medium', 'hard'] });
    const pack = hub.find((s) => s.perPage === 4)!;
    expect(new Set(pack.difficulty).size).toBeGreaterThan(1);
    expect(hub.find((s) => s.largePrint)).toMatchObject({ perPage: 1 });
  });

  it('give the maze pages their sets: kids’ squares for the age pages, adults’ for adults, the sampler on the hub (T22)', () => {
    const shape = (s: MazeSet) => `${s.puzzles}/${s.perPage}`;
    const five = onPage('/printable-mazes/5-year-olds') as MazeSet[];
    const seven = onPage('/printable-mazes/7-year-olds') as MazeSet[];
    const adults = onPage('/printable-mazes/adults') as MazeSet[];
    for (const page of [five, seven, adults]) expect(page.every((s) => s.type === 'maze')).toBe(true);
    expect(five.map(shape)).toEqual(expect.arrayContaining(['1/1', '2/2', '10/1']));
    expect(seven.map(shape)).toEqual(expect.arrayContaining(['1/1', '2/2', '10/1']));
    expect(adults.map(shape)).toEqual(expect.arrayContaining(['1/1', '4/4', '6/6', '12/1']));
    const runs = (page: MazeSet[]) => page.flatMap((s) => s.mazes);
    // Five: small, long and winding (backtracker), corner to corner.
    expect(runs(five).every((m) => m.squares === 'kids' && m.difficulty === 'easy' && m.algorithm === 'backtracker' && m.endpoints === 'corners')).toBe(true);
    expect(runs(five).every((m) => m.cols <= 9 && m.rows <= 11)).toBe(true);
    // Seven: kids' medium, backtracker and Wilson mixed.
    expect(runs(seven).every((m) => m.squares === 'kids' && m.difficulty === 'medium')).toBe(true);
    expect(new Set(runs(seven).map((m) => m.algorithm))).toEqual(new Set(['backtracker', 'wilson']));
    expect(seven.filter((s) => s.puzzles > 1).every((s) => new Set(s.mazes.map((m) => m.algorithm)).size === 2)).toBe(true);
    // Adults: medium and hard presets at adults' squares; the single and the pack hard, with the farthest Finish.
    expect(runs(adults).every((m) => m.squares === 'adults' && m.algorithm === 'wilson')).toBe(true);
    for (const set of adults.filter((s) => s.perPage === 1)) expect(set.mazes.every((m) => m.difficulty === 'hard' && m.endpoints === 'farthest'), set.id).toBe(true);
    expect(adults.find((s) => s.puzzles === 12)!.mazes.every((m) => m.difficulty === 'hard')).toBe(true);
    expect(new Set(runs(adults).map((m) => m.difficulty))).toEqual(new Set(['medium', 'hard']));
    // Hub: a sampler with one maze for each age group, easy to hard.
    const [sampler, ...rest] = onPage('/printable-mazes') as MazeSet[];
    expect(rest).toEqual([]);
    expect(sampler!.mazes.map((m) => [m.squares, m.difficulty])).toEqual([
      ['kids', 'easy'],
      ['kids', 'medium'],
      ['adults', 'hard'],
    ]);
    expect(sampler).toMatchObject({ puzzles: 3, perPage: 1 });
  });

  it('give the blank page 1, 2, 4 and 6 grids a page (T20)', () => {
    const blank = onPage('/printable-sudoku/blank');
    expect(blank.every((s) => s.type === 'sudoku-blank')).toBe(true);
    expect(blank.map((s) => s.perPage).sort()).toEqual([1, 2, 4, 6]);
  });
});

/**
 * The mazes drawn on one page, measured from the drawing itself: each maze's walls (in drawing
 * order, after its answer path, before its two arrow shafts) span its cols × rows squares,
 * every square at least the audience's minimum; an answer page's grey path spans exactly the
 * openings and the centres of its solution's squares.
 */
function checkMazes(page: PackPage, mazes: readonly { result: MazeResult; minCellSizeIn: number }[]) {
  const strokes = page.page.elements.filter((e) => e.kind === 'path' && e.role !== 'answer' && e.fill === undefined);
  const paths = page.page.elements.filter((e) => e.role === 'answer');
  expect(paths).toHaveLength(page.mode === 'answer' ? mazes.length : 0);
  let at = 0;
  mazes.forEach(({ result, minCellSizeIn }, m) => {
    const count = toWallSegmentsCount(result);
    const walls = strokes.slice(at, at + count);
    at += count + 2;
    const width = walls[0]!.kind === 'path' ? walls[0]!.stroke!.width : 0;
    expect(walls.every((w) => w.kind === 'path' && w.stroke!.width === width)).toBe(true);
    const box = union(walls.map((w) => w.bbox));
    const cell = (box.width - width) / result.cols;
    expect((box.height - width) / result.rows).toBeCloseTo(cell, 6);
    expect(cell, `maze ${m + 1}: squares of ${cell.toFixed(2)} pt`).toBeGreaterThanOrEqual(inToPt(minCellSizeIn) - 1e-9);
    if (page.mode !== 'answer') return;
    // The answer path, in maze squares: openings on the outer wall, centres of the solution's squares.
    const x0 = box.x + width / 2;
    const top = box.y + box.height - width / 2;
    const centre = (i: number) => ({ x: x0 + ((i % result.cols) + 0.5) * cell, y: top - (Math.floor(i / result.cols) + 0.5) * cell });
    const out = { N: [0, 1], S: [0, -1], E: [1, 0], W: [-1, 0] } as const;
    const opening = ({ cell: i, side }: MazeResult['openings'][number]) => ({ x: centre(i).x + (out[side][0] * cell) / 2, y: centre(i).y + (out[side][1] * cell) / 2 });
    const points = [opening(result.openings[0]), ...result.solutionPath.map(centre), opening(result.openings[1])];
    const path = paths[m]!;
    if (path.kind !== 'path') throw new Error('path');
    const half = path.stroke!.width / 2;
    const xs = points.map((q) => q.x);
    const ys = points.map((q) => q.y);
    expect(path.bbox.x).toBeCloseTo(Math.min(...xs) - half, 6);
    expect(path.bbox.y).toBeCloseTo(Math.min(...ys) - half, 6);
    expect(path.bbox.x + path.bbox.width).toBeCloseTo(Math.max(...xs) + half, 6);
    expect(path.bbox.y + path.bbox.height).toBeCloseTo(Math.max(...ys) + half, 6);
  });
}

const union = (boxes: readonly { x: number; y: number; width: number; height: number }[]) => {
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return { x, y, width: Math.max(...boxes.map((b) => b.x + b.width)) - x, height: Math.max(...boxes.map((b) => b.y + b.height)) - y };
};

const toWallSegmentsCount = (maze: MazeResult) => toWallSegments(maze).length;

/** Checks every page of a pack: guards, the credit line, puzzles first, answers mirroring and matching them. */
function checkPages(set: PrintableSet, content: PrintableContent, pages: PackPage[]) {
  const jumbo = set.type === 'wordsearch' && set.jumbo === true;
  const checks = { largePrint: set.largePrint, ...(jumbo && { minText: { letters: JUMBO_PRINT.minLetterPt, other: JUMBO_PRINT.minBankPt } }) };
  for (const { page, content: area, box } of pages) {
    expect(elementProblems(page.elements, area, checks)).toEqual([]);
    expect(elementProblems(page.elements.filter((e) => e.role !== 'credit'), box, checks)).toEqual([]);
    expect(page.elements.filter((e) => e.role === 'credit'), 'the credit line').toHaveLength(1);
  }
  expect(pages).toHaveLength(printablePageCount(set));
  const puzzlePages = pages.filter((p) => p.mode === 'puzzle');
  const answerPages = pages.filter((p) => p.mode === 'answer');
  // The answers come last.
  expect(pages.slice(puzzlePages.length).every((p) => p.mode === 'answer')).toBe(true);
  for (const p of puzzlePages) expect(p.page.elements.some((e) => e.role === 'answer')).toBe(false);

  if (content.type === 'sudoku-blank') {
    expect(answerPages).toEqual([]);
    for (const p of puzzlePages) {
      expect(gridDigits(p.page.elements), 'a blank grid holds no digits').toEqual([]);
      expect(p.page.elements.filter((e) => e.kind === 'text' && e.role !== 'credit').map((e) => (e.kind === 'text' ? e.text : ''))).toEqual([set.puzzleTitle]);
    }
    return;
  }

  const order = content.puzzles.map((_, i) => i);
  expect(puzzlePages.flatMap((p) => p.puzzles)).toEqual(order);
  expect(answerPages.flatMap((p) => p.puzzles)).toEqual(order);

  if (content.type === 'maze') {
    const { puzzles } = content;
    expect(answerPages).toHaveLength(puzzlePages.length);
    puzzlePages.forEach((p, k) => {
      const a = answerPages[k]!;
      // The answer sheet mirrors its puzzle sheet: the same mazes, walls, arrows and labels in the same places.
      expect(a.puzzles).toEqual(p.puzzles);
      const ink = (els: readonly DrawnElement[]) => els.filter((e) => e.kind === 'path' && e.role !== 'answer').map((e) => e.bbox);
      expect(ink(a.page.elements)).toEqual(ink(p.page.elements));
      expect(labels(a.page.elements)).toEqual(labels(p.page.elements).map((l) => (set.perPage === 1 ? l.replace(/^Puzzle/, 'Solution') : l)));
      for (const page of [p, a]) checkMazes(page, page.puzzles.map((i) => puzzles[i]!));
    });
    // Maze N on the sheets is the Nth maze of the pack; a pack of one-per-page mazes numbers its headings.
    if (set.perPage > 1) {
      expect(puzzlePages.flatMap((p) => labels(p.page.elements).map((l) => Number(/\d+/.exec(l)![0])))).toEqual(order.map((i) => i + 1));
    }
    if (set.perPage === 1 && set.puzzles > 1) expect(labels(puzzlePages[1]!.page.elements)[0]).toMatch(/^Puzzle 2: Maze · /);
    return;
  }

  if (content.type === 'sudoku') {
    const { puzzles } = content;
    expect(answerPages).toHaveLength(puzzlePages.length);
    puzzlePages.forEach((p, k) => {
      const a = answerPages[k]!;
      // The answer sheet mirrors its puzzle sheet: the same puzzles, grid lines and labels in the same places.
      expect(a.puzzles).toEqual(p.puzzles);
      const outside = (els: readonly DrawnElement[]) => strokes(els);
      expect(outside(a.page.elements)).toEqual(outside(p.page.elements));
      expect(labels(a.page.elements)).toEqual(labels(p.page.elements).map((l) => (set.perPage === 1 ? l.replace(/^Puzzle/, 'Solution') : l)));
      // Puzzle sheets show the givens; answer sheets every cell of each puzzle's own solution.
      expect(gridDigits(p.page.elements)).toEqual(p.puzzles.flatMap((i) => puzzles[i]!.result.puzzle.filter(Boolean)));
      expect(gridDigits(a.page.elements)).toEqual(a.puzzles.flatMap((i) => puzzles[i]!.result.solution));
      const filled = a.page.elements.filter((e) => e.role === 'answer').length;
      expect(filled).toBe(a.puzzles.reduce((n, i) => n + puzzles[i]!.result.puzzle.filter((d) => d === 0).length, 0));
    });
    // Puzzle N on the sheets is the Nth puzzle of the pack.
    if (set.perPage > 1) {
      expect(puzzlePages.flatMap((p) => labels(p.page.elements).map((l) => Number(/\d+/.exec(l)![0])))).toEqual(order.map((i) => i + 1));
    }
    if (set.perPage === 1 && set.puzzles > 1) expect(labels(puzzlePages[1]!.page.elements)[0]).toMatch(/^Puzzle 2: /);
    return;
  }

  const { puzzles } = content;
  for (const p of answerPages) {
    // Each answer shows its puzzle's own grid, letter for letter, with one mark per word.
    expect(gridLetters(p.page.elements)).toEqual(p.puzzles.flatMap((i) => puzzles[i]!.result.grid.flat()));
    const marks = p.page.elements.filter((e) => e.role === 'answer').length;
    expect(marks).toBe(p.puzzles.reduce((sum, i) => sum + puzzles[i]!.result.placements.length, 0));
  }
  for (const p of puzzlePages) expect(gridLetters(p.page.elements)).toEqual(puzzles[p.puzzles[0]!]!.result.grid.flat());
}

describe.each(sets.map((s) => [s.id, s] as const))('%s', (_, set) => {
  it('makes valid puzzles', { timeout: 60_000 }, async () => {
    const content = await contentOf(set);
    if (set.type === 'wordsearch') {
      if (content.type !== 'wordsearch') throw new Error(content.type);
      expect(content.puzzles).toHaveLength(set.puzzles);
      for (const { result } of content.puzzles) {
        expect(verifyWordSearch(result).problems).toEqual([]);
        expect(result.placements).toHaveLength(set.wordsPerPuzzle);
        expect(result.grid).toHaveLength(set.gridSize);
        expect(result.warnings).toEqual([]);
      }
    } else if (set.type === 'sudoku') {
      if (content.type !== 'sudoku') throw new Error(content.type);
      expect(content.puzzles).toHaveLength(set.puzzles);
      content.puzzles.forEach(({ result, level }, i) => {
        // One solution, solvable by logic, rated at its run's level (verifySudoku re-rates it).
        expect(verifySudoku(result).problems).toEqual([]);
        expect(result.rating.difficulty).toBe(sudokuLevelOf(set, i));
        expect(level).toBe(sheetLevelLabel(sudokuLevelOf(set, i), sudokuSizeOf(set, i)));
      });
      expect(new Set(content.puzzles.map((p) => p.result.puzzle.join(''))).size, 'no puzzle twice').toBe(set.puzzles);
    } else if (set.type === 'maze') {
      if (content.type !== 'maze') throw new Error(content.type);
      expect(content.puzzles).toHaveLength(set.puzzles);
      content.puzzles.forEach(({ result, level, minCellSizeIn }, i) => {
        // A perfect maze (one path between any two squares) with its run's size, carving and endpoints.
        expect(verifyMaze(result).problems).toEqual([]);
        const run = mazeRunOf(set, i);
        expect(result.settings).toEqual({ cols: run.cols, rows: run.rows, algorithm: run.algorithm, endpoints: run.endpoints });
        expect(level).toBe(mazeRunLabel(run));
        expect(minCellSizeIn).toBe(MAZE_MIN_CELL_IN[run.squares]);
        // The answer path the PDF draws: from the Start opening through the solution's squares, in order, to the Finish.
        const fit = fitMaze({ x: 0, y: 0, width: 4000, height: 4000 }, { ...mazeSpec(result), mode: 'answer', minCellSizeIn: 0.15 });
        if (!fit.ok) throw new Error(fit.error);
        const { path } = mazeDrawing(fit.layout, result, 'answer');
        const m = fit.layout.maze!;
        const cellAt = (q: { x: number; y: number }) => Math.floor((m.y + m.height - q.y) / fit.layout.cell) * result.cols + Math.floor((q.x - m.x) / fit.layout.cell);
        const inner = path!.points.slice(1, -1).map(cellAt);
        // Only the turns are kept: each is a square of the solution, in its order.
        const steps = inner.map((c) => result.solutionPath.indexOf(c));
        expect(steps.every((s, k) => s >= 0 && (k === 0 || s > steps[k - 1]!))).toBe(true);
        // The ends: the midpoints of the Start and Finish squares' open sides.
        const out = { N: [0, 1], S: [0, -1], E: [1, 0], W: [-1, 0] } as const;
        const opening = ({ cell: c, side }: MazeResult['openings'][number]) => ({
          x: m.x + ((c % result.cols) + 0.5 + out[side][0] / 2) * fit.layout.cell,
          y: m.y + m.height - (Math.floor(c / result.cols) + 0.5 - out[side][1] / 2) * fit.layout.cell,
        });
        expect(result.openings.map((o) => o.cell)).toEqual([result.start, result.end]);
        expect(path!.points[0]!.x).toBeCloseTo(opening(result.openings[0]).x, 9);
        expect(path!.points[0]!.y).toBeCloseTo(opening(result.openings[0]).y, 9);
        expect(path!.points.at(-1)!.x).toBeCloseTo(opening(result.openings[1]).x, 9);
        expect(path!.points.at(-1)!.y).toBeCloseTo(opening(result.openings[1]).y, 9);
        path!.points.slice(1).forEach((q, k) => {
          const prev = path!.points[k]!;
          expect(Math.abs(q.x - prev.x) < 1e-9 || Math.abs(q.y - prev.y) < 1e-9).toBe(true);
        });
      });
      expect(new Set(content.puzzles.map((p) => p.result.cells.join(','))).size, 'no maze twice').toBe(set.puzzles);
    } else {
      expect(content).toEqual({ type: 'sudoku-blank' });
    }
  });

  it('draws pages that pass every check, with answers that mirror and match the puzzles', { timeout: 60_000 }, async () => {
    const content = await contentOf(set);
    for (const pageSize of set.pageSizes) {
      const doc = await createDocument({ title: set.title, author: site.name, fonts, record: true });
      checkPages(set, content, renderPrintablePack(doc, printablePackOptions(set, content, pageSize)));
    }
  });

  it('exports PDFs with embedded fonts, the page size, metadata, and the same bytes every time', { timeout: 60_000 }, async () => {
    for (const pageSize of set.pageSizes) {
      const content = await contentOf(set);
      const first = await printablePdf(set, content, pageSize, fonts);
      const again = await printablePdf(set, content, pageSize, fonts);
      expect(Buffer.from(again).equals(Buffer.from(first)), 'byte-identical').toBe(true);
      const pdf = await inspectPdf(first);
      const size = printableLayout(pageSize, { page: 1, credit: true, largePrint: set.largePrint }).size;
      expect(pdfProblems(pdf, Array.from({ length: printablePageCount(set) }, () => size))).toEqual([]);
      expect(pdf.fonts.length).toBe(printableSetFonts(set).length);
      expect(pdf).toMatchObject({ title: set.title, subject: set.description, author: site.name, producer: site.name, creator: site.name });
    }
  });
});

describe('maze sheet labels', () => {
  it('call the adults’ six-maze sheet quick, not medium, on its pages; the 7 year olds’ two-maze sheet smaller', async () => {
    const six = mazeSets.find((s) => s.id === 'mazes-adults-6-per-page')!;
    expect(difficultyLabel(six)).toBe('Quick');
    expect(six.title).toMatch(/quick/i);
    const content = await contentOf(six);
    expect(content.type === 'maze' && content.puzzles.every((p) => p.level === 'Quick')).toBe(true);
    const doc = await createDocument({ title: six.title, author: site.name, fonts, record: true });
    const texts = renderPrintablePack(doc, printablePackOptions(six, content, 'letter')).flatMap((p) => p.page.elements.flatMap((e) => (e.kind === 'text' ? [e.text] : [])));
    expect(texts.some((t) => t.includes('Quick'))).toBe(true);
    expect(texts.some((t) => /medium/i.test(t))).toBe(false);
    // The preview and the pin draw this first page's model, with the same level word.
    const two = mazeSets.find((s) => s.id === 'mazes-7-year-olds-2-per-page')!;
    expect(two.mazes.every((m) => m.cols === 8 && m.rows === 15)).toBe(true);
    expect(`${two.title} ${two.description}`).toMatch(/smaller/);
  });
});

describe('large print word search (T21)', () => {
  const large = wordSearchSets.filter((s) => s.largePrint);
  type Text = Extract<DrawnElement, { kind: 'text' }>;
  const textSizes = (pages: PackPage[], keep: (e: Text) => boolean) =>
    pages.flatMap((p) => p.page.elements.flatMap((e) => (e.kind === 'text' && keep(e) ? [e.size] : [])));
  const isLetter = (e: Text) => /^[A-Z]$/.test(e.text);

  it.each(large.map((s) => [s.id, s] as const))('%s: every text item at least 16 pt except the credit line, in Atkinson, on Letter and A4', { timeout: 60_000 }, async (_, set) => {
    const content = await contentOf(set);
    for (const pageSize of set.pageSizes) {
      const doc = await createDocument({ title: set.title, author: site.name, fonts, record: true });
      const pages = renderPrintablePack(doc, printablePackOptions(set, content, pageSize));
      expect(Math.min(...textSizes(pages, (e) => e.role !== 'credit'))).toBeGreaterThanOrEqual(LARGE_PRINT_MIN_FONT_PT);
      expect(textSizes(pages, (e) => e.role === 'credit')).toHaveLength(pages.length);
      expect(pages.flatMap((p) => p.page.elements).every((e) => e.kind !== 'text' || e.font.startsWith('atkinson'))).toBe(true);
    }
  });

  it('jumbo: grid letters of 36 to 40 pt, well above easy’s, and the word bank at least 18 pt, puzzle and answer pages, Letter and A4', async () => {
    const set = wordSearchSets.find((s) => s.jumbo)!;
    const easy = wordSearchSets.find((s) => s.id === 'large-print-word-search-easy-v2')!;
    const [content, easyContent] = await Promise.all([contentOf(set), contentOf(easy)]);
    if (content.type !== 'wordsearch') throw new Error(content.type);
    // Short words only: none longer than maxLetters.
    for (const { result } of content.puzzles) expect(Math.max(...result.placements.map((p) => p.word.length))).toBeLessThanOrEqual(set.maxLetters!);
    for (const pageSize of set.pageSizes) {
      const render = async (s: PrintableSet, c: PrintableContent) =>
        renderPrintablePack(await createDocument({ title: s.title, author: site.name, fonts, record: true }), printablePackOptions(s, c, pageSize));
      const pages = await render(set, content);
      expect(pages.map((p) => p.mode)).toEqual(['puzzle', 'answer']);
      const letters = textSizes(pages, isLetter);
      expect(Math.min(...letters)).toBeGreaterThanOrEqual(JUMBO_PRINT.minLetterPt);
      expect(Math.max(...letters)).toBeLessThanOrEqual(JUMBO_PRINT.maxLetterPt + 1e-9);
      expect(Math.min(...textSizes(pages, (e) => e.role !== 'credit' && !isLetter(e)))).toBeGreaterThanOrEqual(JUMBO_PRINT.minBankPt);
      // Visibly bigger than the easy large print puzzle: at least a quarter larger.
      const easyLetters = textSizes(await render(easy, easyContent), isLetter);
      expect(Math.min(...letters), pageSize).toBeGreaterThanOrEqual(1.25 * Math.max(...easyLetters));
    }
  });

  it('jumbo: the preview draws the PDF’s first page at the jumbo letter size', async () => {
    const files = await printableFiles(wordSearchSets.find((s) => s.jumbo)!.id);
    if (files.content.type !== 'wordsearch') throw new Error(files.content.type);
    const doc = await createDocument({ title: 'T', author: site.name, fonts, record: true });
    const [first] = renderPrintablePack(doc, printablePackOptions(files.set, files.content, 'letter'));
    const texts = first!.page.elements.filter((e): e is Text => e.kind === 'text');
    expect((files.preview.match(/<use /g) ?? []).length).toBe(texts.reduce((n, e) => n + e.text.replace(/ /g, '').length, 0));
    const page = wordSearchPage(files.content.puzzles[0]!.result, { pageSize: 'letter', largePrint: true, title: files.set.puzzleTitle, credit: null, mode: 'puzzle', ...JUMBO_PRINT });
    if (!page.ok) throw new Error(page.error);
    const letters = page.page.texts.filter((t) => t.role === 'letter');
    expect(letters[0]!.size).toBe(texts.find(isLetter)!.size);
    expect(letters[0]!.size).toBeGreaterThanOrEqual(JUMBO_PRINT.minLetterPt);
  });
});

describe('large print sudoku', () => {
  it('keeps every digit and heading at 16 pt or more (the harness checks it page by page)', async () => {
    const set = sudokuSets.find((s) => s.largePrint)!;
    const content = await contentOf(set);
    const doc = await createDocument({ title: set.title, author: site.name, fonts, record: true });
    const pages = renderPrintablePack(doc, printablePackOptions(set, content, 'letter'));
    const sizes = pages.flatMap((p) => p.page.elements.flatMap((e) => (e.kind === 'text' && e.role !== 'credit' ? [e.size] : [])));
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(16);
    expect(SUDOKU_STYLES.largePrint.minDigitSize).toBe(16);
  });
});

describe('preview and pin', () => {
  const set = wordSearchSets.find((s) => s.id === 'christmas-word-search-kids-v2')!;

  it('draws the makers’ page model: one glyph per letter, placed as the PDF places it', async () => {
    const content = await contentOf(set);
    if (content.type !== 'wordsearch') throw new Error(content.type);
    const [puzzle] = content.puzzles;
    const page = wordSearchPage(puzzle!.result, { pageSize: 'letter', largePrint: false, title: puzzle!.title, credit: null, mode: 'puzzle' });
    if (!page.ok) throw new Error(page.error);
    const svg = pageSvg(page.page, ttfGlyphs, { title: 'Test' });
    const glyphs = page.page.texts.reduce((n, t) => n + t.text.replace(/ /g, '').length, 0);
    expect(svg.match(/<use /g)).toHaveLength(glyphs);
    expect(svg).toContain(`viewBox="0 0 612 792"`);
    // A centred grid letter's glyph starts half its advance left of the cell centre.
    const letter = page.page.texts.find((t) => t.role === 'letter')!;
    const run = ttfGlyphs.layout(letter.font, letter.text);
    const left = letter.x - (run.glyphs[0]!.advance * letter.size) / run.unitsPerEm / 2;
    const r = (n: number) => Math.round(n * 100) / 100;
    expect(svg).toContain(`translate(${r(left)} ${r(letter.y)})`);
  });

  it('makes a 1000 × 1500 pin under the size limit, and the files once per build', async () => {
    const files = await printableFiles(set.id);
    expect(await printableFiles(set.id)).toBe(files);
    const png = Buffer.from(files.pin);
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([PIN_SIZE.width, PIN_SIZE.height]);
    expect(png.length).toBeLessThan(PIN_MAX_BYTES);
    expect(files.preview.length).toBeLessThan(40_000);
    expect(Object.keys(files.pdfs)).toEqual(['letter', 'a4']);
    expect(printablePdfPath(set, 'a4')).toBe('/printables/christmas-word-search-kids-v2-a4.pdf');
  });

  it.each(['sudoku-sampler', 'hard-sudoku-4-per-page', 'easy-sudoku-1-per-page', 'blank-sudoku-6-per-page'])(
    '%s: the preview is the first PDF page: its lines, frames and digits, labels included',
    { timeout: 30_000 },
    async (id) => {
      const files = await printableFiles(id);
      const doc = await createDocument({ title: 'T', author: site.name, fonts, record: true });
      const [first] = renderPrintablePack(doc, printablePackOptions(files.set, files.content, 'letter'));
      const els = first!.page.elements;
      const lines = els.filter((e) => e.kind === 'path').length;
      // Each sudoku line is one <line>; each grid frame one <rect> (plus the paper's).
      const svgLines = (files.preview.match(/<line /g) ?? []).length;
      const svgRects = (files.preview.match(/<rect /g) ?? []).length - 1;
      expect(svgLines + svgRects).toBe(lines);
      const glyphs = els.reduce((n, e) => n + (e.kind === 'text' ? e.text.replace(/ /g, '').length : 0), 0);
      expect((files.preview.match(/<use /g) ?? []).length).toBe(glyphs);
      expect(files.preview.length).toBeLessThan(80_000);
      expect(files.pin.length).toBeLessThan(PIN_MAX_BYTES);
    },
  );
});

describe('maze previews (T22)', () => {
  it.each(mazeSets.map((s) => [s.id] as const))('%s: the preview is the first PDF page: one wall path and two arrows per maze, every glyph', { timeout: 30_000 }, async (id) => {
    const files = await printableFiles(id);
    const doc = await createDocument({ title: 'T', author: site.name, fonts, record: true });
    const [first] = renderPrintablePack(doc, printablePackOptions(files.set, files.content, 'letter'));
    const els = first!.page.elements;
    const mazes = first!.puzzles.length;
    expect((files.preview.match(/<path d="M/g) ?? []).length).toBe(mazes);
    expect((files.preview.match(/<polygon /g) ?? []).length).toBe(2 * mazes);
    expect((files.preview.match(/<polyline /g) ?? []).length).toBe(0);
    const glyphs = els.reduce((n, e) => n + (e.kind === 'text' ? e.text.replace(/ /g, '').length : 0), 0);
    expect((files.preview.match(/<use /g) ?? []).length).toBe(glyphs);
    expect(files.preview.length).toBeLessThan(120_000);
    expect(files.pin.length).toBeLessThan(PIN_MAX_BYTES);
  });
});

/*
 * Golden fingerprints: each set's puzzles (word search: grid and placements; sudoku: givens
 * and solution) for its fixed seed. The files are offered for download, so once the site
 * launches these freeze with the engines' outputVersion (docs/engines.md); before that they
 * may be updated for intended changes.
 */
const GOLDEN: Record<string, string> = {
  'christmas-word-search-adults-v2': 'dc0516341cb4758e',
  'christmas-word-search-hard': 'bff42fdce1793909',
  'christmas-word-search-kids-v2': 'cb0cd6eb7a31d173',
  'christmas-word-search-large-print': '3c1679ecdbacdc73',
  'christmas-word-search-pack-v2': '6c29004a62a07418',
  'easy-sudoku-1-per-page': '61d6994b6f6b36e0',
  'large-print-word-search-birds': '49fa9318f0c04696',
  'large-print-word-search-easy-v2': 'e093837b504a985a',
  'large-print-word-search-garden': 'fadb881520f36e02',
  'large-print-word-search-jumbo': 'b3f77651881d0c47',
  'large-print-word-search-medium': '6eeea08a8f420e71',
  'large-print-word-search-music': '56f4c25ae1f41dc6',
  'large-print-word-search-nostalgia': '74476804e65a2e06',
  'large-print-word-search-pack-v2': 'df8a012353d6797c',
  'large-print-word-search-travel-v2': 'ed3867d745c50b70',
  'easy-sudoku-4-per-page': 'b0357a5985eb0d2a',
  'easy-sudoku-6-per-page': '9197bc7971222182',
  'easy-sudoku-pack': '066856c98eb62c33',
  'expert-sudoku-1-per-page': '46d033911665df44',
  'hard-and-expert-sudoku-6-per-page': '51022121f4da7cf3',
  'hard-and-expert-sudoku-pack': 'f63f9f73b254d922',
  'hard-sudoku-1-per-page': '8021bbdcc205ed40',
  'hard-sudoku-4-per-page': '0d24bf1cdffd59cd',
  'maze-sampler': '35ceee20f850e4b1',
  'mazes-5-year-olds-1-per-page': '4b3c7da209fbaa2c',
  'mazes-5-year-olds-2-per-page': 'ba61d88b105a5e27',
  'mazes-5-year-olds-pack': '1d86e2ebbbeaca8d',
  'mazes-7-year-olds-1-per-page': '7cda481b39870c61',
  'mazes-7-year-olds-2-per-page': 'f0ac9fda917f6f36',
  'mazes-7-year-olds-pack': '7c793285fa8d3a76',
  'mazes-adults-4-per-page': '25a85963a15c1e7c',
  // The level word became “Quick” (the mazes are unchanged: with “Medium” they hash to b04696fa25eb8485).
  'mazes-adults-6-per-page': '6f3426fc0a662344',
  'kids-sudoku-4x4-easy': '608c09e9bee9f799',
  'kids-sudoku-4x4-medium': '27b40d3747b037f6',
  'kids-sudoku-6x6-easy': '6d32fec107278d45',
  'kids-sudoku-6x6-medium': 'f4c7a5696be18804',
  'kids-sudoku-pack': '2bde1c994b5229f4',
  'mazes-adults-hard-1-per-page': 'dbb82e666763f47b',
  'mazes-adults-hard-pack': '1a35abfb9a428350',
  'medium-sudoku-1-per-page': 'd3c901bffa074f3f',
  'medium-sudoku-4-per-page': '607105362eada35e',
  'medium-sudoku-6-per-page': '2a610194243dd90a',
  'medium-sudoku-pack': '225f19011fc522a0',
  'sudoku-4-per-page': '4e866ab3a0349ed6',
  'sudoku-large-print': 'c5dade48d78f33fa',
  'sudoku-sampler': 'e2e747bf0b915d18',
  'easter-word-search-adults': '048e3141086fac4f',
  'easter-word-search-hard': '4e3f3e472703f1d4',
  'easter-word-search-kids': 'b6098ff47deb28dd',
  'easter-word-search-large-print': 'a983b874ea5d0a11',
  'easter-word-search-pack': '001b6477d52b0a58',
  'st-patricks-word-search-adults': '4f92d06c0f7c5fb8',
  'st-patricks-word-search-hard': '40c43ca61ea12620',
  'st-patricks-word-search-kids': '1126786c846e72e4',
  'st-patricks-word-search-large-print': 'e5062472f487bc3f',
  'st-patricks-word-search-pack': 'c0d42e18609b4ef9',
  'thanksgiving-word-search-adults': '901cdb2d0bf39f46',
  'thanksgiving-word-search-hard': 'c763b50cd1d721f3',
  'thanksgiving-word-search-kids': 'a17dae7ca9f128c7',
  'thanksgiving-word-search-pack-v2': 'c6f4530759a87e07',
  'valentines-word-search-adults': 'fd065dda7efe69c4',
  'valentines-word-search-hard': '57c10fa3d2ed9849',
  'valentines-word-search-kids': '4aa88cb18652a64a',
  'valentines-word-search-large-print': '66367a373f29098b',
  'valentines-word-search-pack': 'c33f239b540f71c9',
};

const fingerprint = (content: PrintableContent): string => {
  const data =
    content.type === 'wordsearch'
      ? content.puzzles.map((p) => [p.title, p.result.grid, p.result.placements])
      : content.type === 'sudoku'
        ? content.puzzles.map((p) => [p.level, p.result.puzzle, p.result.solution])
        : content.type === 'maze'
          ? content.puzzles.map((p) => [p.level, p.result.settings, p.result.cells, p.result.openings])
          : [];
  return createHash('sha256').update(JSON.stringify(data)).digest('hex').slice(0, 16);
};

/*
 * Sets replaced when blocklist version 2 changed their filler (F-015): the fingerprints their
 * old URLs had. With version 1 the new set's spec still makes exactly that puzzle.
 */
const REPLACED_V1: Record<string, string> = {
  'christmas-word-search-kids-v2': '7d558e55c8e31b11',
  'christmas-word-search-adults-v2': 'a29e54202fbebd63',
  'christmas-word-search-pack-v2': '3e886794f56f8b5e',
  'large-print-word-search-easy-v2': '04962c12d932a851',
  'large-print-word-search-travel-v2': 'e7a1a334fce4e96f',
  'large-print-word-search-pack-v2': 'e38243887a2ed291',
  'thanksgiving-word-search-pack-v2': '890adc4d9e8cc3df',
};

describe('golden puzzles', () => {
  it.each(sets.filter((s) => s.type !== 'sudoku-blank').map((s) => [s.id, s] as const))('%s', { timeout: 60_000 }, async (id, set) => {
    expect(fingerprint(await printableContent(set, lists))).toBe(GOLDEN[id]);
  });
});

describe('sets replaced for blocklist version 2', () => {
  it.each(Object.entries(REPLACED_V1))('%s: with version 1 lists, the puzzles the old URL had', { timeout: 60_000 }, async (id, golden) => {
    const set = wordSearchSets.find((s) => s.id === id)!;
    const items = printableJobItems(set, lists).map((item) => (item.kind === 'wordsearch' ? { ...item, options: { ...item.options, blocklistVersion: 1 } } : item));
    const results = await runJobNow({ jobId: id, bookSeed: set.seed, items });
    const puzzles = results.map((item, i) => {
      if (item?.type !== 'item' || item.kind !== 'wordsearch') throw new Error('no puzzle');
      return { result: item.result, title: set.puzzles === 1 ? set.puzzleTitle : lists.get(set.wordLists[i % set.wordLists.length]!)!.title };
    });
    expect(fingerprint({ type: 'wordsearch', puzzles })).toBe(golden);
  });
});
