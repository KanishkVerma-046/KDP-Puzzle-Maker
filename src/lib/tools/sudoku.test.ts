import { describe, expect, it } from 'vitest';
import { deriveSeed, generateSudoku, SUDOKU_TECHNIQUES, type SudokuRating } from '@lib/puzzles';
import { runJobNow } from '@lib/workers/run-now';
import {
  bandTechniques,
  clampPerPage,
  hardestTechnique,
  levelDescription,
  parseSudokuSearch,
  pdfFileName,
  perPageAllowed,
  perPageNote,
  sheetSummary,
  SUDOKU_DEFAULTS,
  sudokuAsText,
  sudokuJobItems,
  sudokuSearch,
  TECHNIQUE_NAMES,
  techniqueList,
  techniquesUsed,
  titleProblem,
  levelForSize,
  sheetLevelLabel,
  smallLevelDescription,
} from './sudoku';

const spec = { pageSize: 'letter', largePrint: false, title: 'Sudoku', difficulty: 'medium', answerPage: true, credit: null } as const;

describe('sudoku settings in the URL', () => {
  it('round-trips every setting but the title, which never goes into the address', () => {
    const s = { title: 'Class 4B', size: 9, difficulty: 'expert', perPage: 4, largePrint: true, pageSize: '6x9', answerPage: false, credit: true, seed: 4294967295 } as const;
    expect(sudokuSearch(s)).toBe('?level=expert&per=4&lp=on&page=6x9&answers=off&credit=on&seed=4294967295');
    expect(parseSudokuSearch(sudokuSearch(s))).toEqual({ ...s, title: SUDOKU_DEFAULTS.title });
    // Links made before still open with their title.
    expect(parseSudokuSearch(`${sudokuSearch(s)}&title=Class+4B`)).toEqual(s);
  });

  it('writes only what differs from the defaults, and the seed', () => {
    expect(sudokuSearch(SUDOKU_DEFAULTS)).toBe('?seed=2026');
    expect(parseSudokuSearch('')).toEqual(SUDOKU_DEFAULTS);
  });

  it('falls back to the default, quietly and one by one, for anything invalid', () => {
    const parsed = parseSudokuSearch('?level=impossible&per=3&lp=maybe&page=9x9&answers=no&credit=yes&seed=-4&title=' + 'x'.repeat(80));
    expect(parsed).toEqual({ ...SUDOKU_DEFAULTS, title: 'x'.repeat(60) });
    expect(parseSudokuSearch('?per=6.0').perPage).toBe(1);
    expect(parseSudokuSearch('?per=2&level=hard&page=a4').perPage).toBe(2);
    expect(parseSudokuSearch('?credit=off').credit).toBe(false);
  });
});

describe('puzzles per page', () => {
  it('offers every count the fit check allows for both pages, and only those', () => {
    expect(perPageAllowed(spec)).toEqual([1, 2, 4, 6]);
    expect(perPageAllowed({ ...spec, largePrint: true })).toEqual([1, 2, 4]);
    expect(perPageAllowed({ ...spec, pageSize: '5x8' })).toEqual([1, 2, 4]);
    expect(perPageAllowed({ ...spec, pageSize: '6x9', largePrint: true })).toEqual([1]);
  });

  it('says why the count is limited, naming the page and large print', () => {
    expect(perPageNote(spec, [1, 2, 4, 6])).toBeNull();
    expect(perPageNote({ ...spec, largePrint: true }, [1, 2, 4])).toBe(
      'Large print on Letter fits up to 4 puzzles per page; more would take the digits under our minimum size.',
    );
    expect(perPageNote({ ...spec, pageSize: '6x9', largePrint: true }, [1])).toMatch(/^Large print on 6\u00A0× 9\u00A0in fits up to 1 puzzle per page/);
  });

  it('clamps a count the page can’t hold to the largest one below it', () => {
    expect(clampPerPage(6, [1, 2, 4])).toBe(4);
    expect(clampPerPage(4, [1])).toBe(1);
    expect(clampPerPage(2, [1, 2, 4, 6])).toBe(2);
  });

  it('flags a title too long for the heading', () => {
    expect(titleProblem(spec)).toBeNull();
    expect(titleProblem({ ...spec, pageSize: '5x8', largePrint: true, title: 'A very long title for a sudoku page' })).toBe(
      'This title is too long for a large-print 5\u00A0× 8\u00A0in page. Shorten it.',
    );
  });
});

describe('the worker job', () => {
  it('makes one item per puzzle, labelled puzzle-1 …, each seeded from the job seed', async () => {
    const items = sudokuJobItems({ difficulty: 'easy', perPage: 4 });
    expect(items.map((i) => i.label)).toEqual(['puzzle-1', 'puzzle-2', 'puzzle-3', 'puzzle-4']);
    const made = await runJobNow({ jobId: 't', bookSeed: 77, items });
    made.forEach((item, i) => {
      if (item.type !== 'item' || item.kind !== 'sudoku') throw new Error('expected a sudoku');
      expect(item.seed).toBe(deriveSeed(77, `puzzle-${i + 1}`));
      expect(item.result).toEqual(generateSudoku({ difficulty: 'easy', seed: deriveSeed(77, `puzzle-${i + 1}`) }));
    });
    // A smaller sheet is the start of a larger one: same seed, same first puzzles.
    const two = await runJobNow({ jobId: 't', bookSeed: 77, items: sudokuJobItems({ difficulty: 'easy', perPage: 2 }) });
    expect(two.map((i) => i.type === 'item' && i.result)).toEqual(made.slice(0, 2).map((i) => i.type === 'item' && i.result));
  });
});

describe('techniques in plain words', () => {
  it('names every technique', () => {
    expect(Object.keys(TECHNIQUE_NAMES).sort()).toEqual(SUDOKU_TECHNIQUES.map((t) => t.name).sort());
  });

  it('lists the techniques a solve used in the rater’s order, easiest first', () => {
    const rating: SudokuRating = {
      difficulty: 'hard',
      score: 0,
      clueCount: 24,
      techniques: { ...Object.fromEntries(SUDOKU_TECHNIQUES.map((t) => [t.name, 0])), xWing: 1, nakedSingle: 9, hiddenSingle: 40, pointing: 2 } as SudokuRating['techniques'],
    };
    expect(techniquesUsed(rating).map((t) => t.name)).toEqual(['Hidden single', 'Naked single', 'Pointing pair or triple', 'X-wing']);
    expect(techniquesUsed(rating).map((t) => t.steps)).toEqual([40, 9, 2, 1]);
    expect(hardestTechnique(rating)).toMatchObject({ name: 'X-wing', band: 'hard' });
  });

  it('matches a generated puzzle: its hardest technique is in its band', () => {
    for (const difficulty of ['easy', 'medium', 'hard', 'expert'] as const) {
      const r = generateSudoku({ difficulty, seed: 5 });
      expect(hardestTechnique(r.rating)!.band).toBe(difficulty);
    }
  });

  it('describes each level from the technique bands', () => {
    expect(bandTechniques('hard')).toEqual(['Naked triple', 'Hidden triple', 'X-wing', 'Skyscraper', '2-string kite']);
    expect(levelDescription('easy')).toBe('Singles only: every step is a hidden single or naked single.');
    expect(levelDescription('medium')).toBe('Needs at least one pointing pair or triple, box-line reduction, naked pair or hidden pair.');
    expect(levelDescription('hard')).toBe('Needs at least one naked triple, hidden triple, X-wing, skyscraper or 2-string kite.');
    expect(levelDescription('expert')).toBe('Needs at least one swordfish, XY-wing or XYZ-wing.');
  });
});

describe('page words', () => {
  it('names the file after the title and difficulty', () => {
    expect(pdfFileName('Sudoku', 'hard')).toBe('hard-sudoku.pdf');
    expect(pdfFileName('', 'easy')).toBe('easy-sudoku.pdf');
    expect(pdfFileName('Class 4B Sudoku', 'medium')).toBe('class-4b-medium-sudoku.pdf');
    expect(pdfFileName('Café puzzles!', 'expert')).toBe('cafe-puzzles-expert-sudoku.pdf');
  });

  it('gives the grid as 9 rows of digits with dots for blanks', () => {
    const r = generateSudoku({ difficulty: 'easy', seed: 1 });
    const rows = sudokuAsText(r.puzzle);
    expect(rows).toHaveLength(9);
    for (const row of rows) expect(row).toMatch(/^[1-9.]( [1-9.]){8}$/);
    expect(rows.join(' ').replaceAll(' ', '').replaceAll('.', '0')).toBe(r.puzzle.join(''));
  });

  it('summarises a sheet for screen readers', () => {
    const one = generateSudoku({ difficulty: 'hard', seed: 1 });
    expect(sheetSummary([one])).toBe(`One hard sudoku: ${one.rating.clueCount} clues.`);
    expect(sheetSummary([one, one])).toBe(`2 hard sudoku: puzzle 1, ${one.rating.clueCount} clues; puzzle 2, ${one.rating.clueCount} clues.`);
  });
});

describe('techniqueList', () => {
  it('names a band’s techniques for a sentence, from the rater’s bands', () => {
    expect(techniqueList('easy')).toBe('hidden single or naked single');
    expect(techniqueList('expert', 'and')).toBe('swordfish, XY-wing and XYZ-wing');
    expect(techniqueList('hard').split(', ').length + 1).toBe(SUDOKU_TECHNIQUES.filter((t) => t.band === 'hard').length);
  });
});

describe('grid sizes (T20b)', () => {
  it('puts the size in the URL, and reads only the levels the size offers', () => {
    const small = { ...SUDOKU_DEFAULTS, size: 4 as const, difficulty: 'easy' as const };
    expect(sudokuSearch(small)).toBe('?size=4&level=easy&seed=2026');
    expect(parseSudokuSearch('?size=4&level=easy&seed=2026')).toEqual(small);
    expect(parseSudokuSearch('?size=6&level=hard')).toMatchObject({ size: 6, difficulty: 'medium' });
    expect(parseSudokuSearch('?size=5')).toMatchObject({ size: 9 });
    expect(parseSudokuSearch('?size=4.0')).toMatchObject({ size: 9 });
    expect(levelForSize('expert', 4)).toBe('medium');
    expect(levelForSize('easy', 6)).toBe('easy');
    expect(levelForSize('hard', 9)).toBe('hard');
  });

  it('makes job items with the size, and a deck place for each 4 × 4 puzzle', () => {
    expect(sudokuJobItems({ difficulty: 'easy', perPage: 2 })[0]!.options).toEqual({ difficulty: 'easy' });
    expect(sudokuJobItems({ difficulty: 'easy', perPage: 2, size: 6, seed: 1 }).map((i) => i.options)).toEqual([
      { difficulty: 'easy', size: 6 },
      { difficulty: 'easy', size: 6 },
    ]);
    expect(sudokuJobItems({ difficulty: 'medium', perPage: 2, size: 4, seed: 7 }).map((i) => i.options)).toEqual([
      { difficulty: 'medium', size: 4, deck: { seed: 'deck-7', index: 0 } },
      { difficulty: 'medium', size: 4, deck: { seed: 'deck-7', index: 1 } },
    ]);
    expect(() => sudokuJobItems({ difficulty: 'easy', perPage: 1, size: 4 })).toThrow(/seed/);
  });

  it('names files, labels and levels by size', () => {
    expect(pdfFileName('Sudoku', 'easy', 4)).toBe('easy-4x4-sudoku.pdf');
    expect(pdfFileName('Sudoku', 'hard')).toBe('hard-sudoku.pdf');
    expect(sheetLevelLabel('easy', 6)).toBe('6 × 6 · Easy');
    expect(sheetLevelLabel('easy')).toBe('Easy');
    expect(smallLevelDescription('easy', 4)).toBe('Singles only, 8 to 10 of the 16 squares given.');
    const small = generateSudoku({ size: 4, difficulty: 'easy', seed: 3 });
    expect(sheetSummary([small])).toBe(`One easy 4 × 4 sudoku: ${small.rating.clueCount} clues.`);
    expect(sudokuAsText([1, 0, 3, 4, 3, 4, 1, 2, 2, 1, 4, 3, 4, 3, 2, 1])).toEqual(['1 . 3 4', '3 4 1 2', '2 1 4 3', '4 3 2 1']);
  });

  it('fits up to six small grids a page on Letter, and large print fewer on small trims', () => {
    for (const size of [4, 6] as const) {
      expect(perPageAllowed({ ...spec, size, difficulty: 'easy' })).toEqual([1, 2, 4, 6]);
      expect(perPageAllowed({ ...spec, size, difficulty: 'easy', largePrint: true, pageSize: '5x8' }).length).toBeGreaterThan(0);
    }
  });
});

