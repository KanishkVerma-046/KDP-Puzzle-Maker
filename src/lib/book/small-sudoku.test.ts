import { describe, expect, it } from 'vitest';
import { runJobNow } from '@lib/workers/run-now';
import { howToPlayCopy, SUDOKU_BOX_EXAMPLES } from './examples';
import { layoutHowToPlayPage, sudokuBoxDigits } from './front-matter';
import { planJobs, sudokuDeckSeed } from './jobs';
import { bookSudokuSizes, layoutBook } from './layout';
import { bookLimits } from './limits';
import { bookPreset } from './presets';
import { BOOK_LIMITS, defaultBookSpec, defaultSection, validateBookSpec, type BookSpec, type SudokuSectionSpec } from './spec';

/* 4 × 4 and 6 × 6 sudoku sections in a book (T20b). */

const small = (patch: Partial<SudokuSectionSpec>, id = 's1'): SudokuSectionSpec => ({ ...defaultSection('sudoku', id), ...patch });
const book = (...sections: SudokuSectionSpec[]): BookSpec => ({ ...defaultBookSpec(), trim: '8.5x11', sections });
const errors = (spec: BookSpec) => layoutBook(spec).issues.filter((i) => i.severity === 'error');

describe('sudoku sections by grid size', () => {
  it('default to 9 × 9 and read 6 and 4, refusing other sizes', () => {
    expect(validateBookSpec({ sections: [{ type: 'sudoku' }] }).spec.sections[0]).toMatchObject({ size: 9 });
    expect(validateBookSpec({ sections: [{ type: 'sudoku', size: 4, difficulty: 'easy' }] }).spec.sections[0]).toMatchObject({ size: 4 });
    const { spec, issues } = validateBookSpec({ sections: [{ type: 'sudoku', size: 5 }] });
    expect(spec.sections[0]).toMatchObject({ size: 9 });
    expect(issues).toEqual([{ path: 'sections[0].size', message: 'Section 1 (Sudoku): the grid size must be 9, 6 or 4.' }]);
  });

  it('allow only easy and medium on the small grids, as a clear issue by the difficulty', () => {
    expect(validateBookSpec({ sections: [{ type: 'sudoku', size: 6, difficulty: { easy: 50, medium: 50 } }] }).issues).toEqual([]);
    for (const difficulty of ['hard', { easy: 50, hard: 50 }]) {
      const { issues } = validateBookSpec({ sections: [{ type: 'sudoku', size: 4, difficulty }] });
      expect(issues).toEqual([{ path: 'sections[0].difficulty', message: 'Section 1 (Sudoku): 4 × 4 sudoku comes in easy and medium. Choose one of them, or a mix of the two.' }]);
    }
  });

  it('hold up to 288 puzzles in a 4 × 4 section, one per grid, with a blocking issue by the count beyond it', () => {
    expect(BOOK_LIMITS.fourByFourPuzzles).toBe(288);
    expect(errors(book(small({ size: 4, difficulty: 'easy', count: 288, perPage: 4 })))).toEqual([]);
    const over = errors(book(small({ size: 4, difficulty: 'easy', count: 289, perPage: 4 })));
    expect(over).toEqual([
      expect.objectContaining({
        path: 'sections[0].count',
        message: 'Section 1 (Sudoku): a 4 × 4 section holds up to 288 puzzles. There are only 288 different 4 × 4 grids, and no two puzzles in a section share one.',
      }),
    ]);
    // 6 × 6 and 9 × 9 sections keep the usual limit.
    expect(errors(book(small({ size: 6, difficulty: 'easy', count: 500, perPage: 4 })))).toEqual([]);
  });

  it('give 4 × 4 items a deck place per section and variant; small items their size; 9 × 9 items as before', () => {
    const spec = book(small({ size: 4, difficulty: 'easy', count: 3 }, 'a'), small({ size: 6, difficulty: 'medium', count: 2 }, 'b'), small({ count: 1 }, 'c'));
    const { items } = planJobs(layoutBook(spec));
    expect(items.map((i) => i.options)).toEqual([
      { difficulty: 'easy', size: 4, deck: { seed: sudokuDeckSeed(spec.seed, 'a'), index: 0 } },
      { difficulty: 'easy', size: 4, deck: { seed: sudokuDeckSeed(spec.seed, 'a'), index: 1 } },
      { difficulty: 'easy', size: 4, deck: { seed: sudokuDeckSeed(spec.seed, 'a'), index: 2 } },
      { difficulty: 'medium', size: 6 },
      { difficulty: 'medium', size: 6 },
      { difficulty: 'medium' },
    ]);
    expect(sudokuDeckSeed(1, 'a', 1)).not.toBe(sudokuDeckSeed(1, 'a', 0));
  });

  it('lays out 1, 2 and 4 to a page with thumbnails for both small sizes on the common trims', () => {
    for (const trim of ['8.5x11', '8x10', '6x9', '5x8']) {
      for (const size of [4, 6] as const) {
        for (const perPage of [1, 2, 4] as const) {
          const spec = { ...book(small({ size, difficulty: 'easy', count: 72, perPage })), trim };
          const layout = layoutBook(spec);
          expect(errors(spec), `${trim} ${size} ${perPage}`).toEqual([]);
          expect(bookLimits(layout).sections[0]!.perPage, `${trim} ${size}`).toContain(perPage);
        }
      }
    }
  });

  it('makes every puzzle of a 100-puzzle 4 × 4 section different, with 100 different solution grids', async () => {
    const spec = book(small({ size: 4, difficulty: { easy: 50, medium: 50 }, count: 100, perPage: 4 }));
    const plan = planJobs(layoutBook(spec));
    const made = (await runJobNow({ jobId: 'b', bookSeed: plan.bookSeed, items: plan.items })).map((e) => {
      if (e?.type !== 'item' || e.kind !== 'sudoku') throw new Error('not made');
      return e.result;
    });
    expect(new Set(made.map((r) => r.puzzle.join(''))).size).toBe(100);
    expect(new Set(made.map((r) => r.solution.join(''))).size).toBe(100);
    console.log(`4 × 4 section of 100: ${new Set(made.map((r) => r.puzzle.join(''))).size} distinct puzzles, ${new Set(made.map((r) => r.solution.join(''))).size} distinct solution grids`);
  });
});

describe('how to play sudoku by grid size', () => {
  it('reads as before for a 9 × 9 book', () => {
    const copy = howToPlayCopy('sudoku');
    expect(copy.paragraphs[0]).toBe('Fill the grid so that every row, every column and every 3 × 3 box holds each digit from 1 to 9 exactly once.');
    expect(copy.caption).toBe('This box is missing only a 5, so 5 goes in the empty square.');
  });

  it('names the small grids’ boxes and digits', () => {
    expect(howToPlayCopy('sudoku', [4]).paragraphs[0]).toBe('Fill the grid so that every row, every column and every 2 × 2 box holds each digit from 1 to 4 exactly once.');
    expect(howToPlayCopy('sudoku', [4]).caption).toBe('This box is missing only a 4, so 4 goes in the empty square.');
    expect(howToPlayCopy('sudoku', [6]).paragraphs[0]).toBe('Fill the grid so that every row, every column and every 2 × 3 box holds each digit from 1 to 6 exactly once.');
    expect(howToPlayCopy('sudoku', [4, 6]).paragraphs[0]).toBe(
      'Fill each grid so that every row, every column and every box holds each digit exactly once: from 1 to 6 in a 6 × 6 grid and from 1 to 4 in a 4 × 4 grid.',
    );
    expect(howToPlayCopy('sudoku', [6, 4]).caption).toBe('This box is missing only a 5, so 5 goes in the empty square.');
  });

  it('draws the largest grid’s box: 2 × 3 for a kids’ book with both sizes, its missing digit grey', () => {
    const spec = bookPreset('kids-sudoku')!.spec;
    expect(bookSudokuSizes(spec)).toEqual([6, 4]);
    const page = layoutHowToPlayPage('sudoku', { x: 54, y: 54, width: 504, height: 684 }, { largePrint: false, answerStyle: 'line', sudokuSizes: [6, 4] }, 'here');
    if (!page.ok || page.figure?.type !== 'sudoku') throw new Error('no figure');
    const { layout } = page.figure;
    expect(layout.example).toBe(SUDOKU_BOX_EXAMPLES[6]);
    expect(layout.grid.width / layout.grid.height).toBeCloseTo(3 / 2, 9);
    const digits = sudokuBoxDigits(layout);
    expect(digits.map((d) => d.digit).sort()).toEqual([1, 2, 3, 4, 5, 6]);
    expect(digits.filter((d) => d.answer).map((d) => d.digit)).toEqual([5]);
    for (const [size, example] of Object.entries(SUDOKU_BOX_EXAMPLES)) {
      expect([...example.digits.filter(Boolean), example.answer].sort(), size).toEqual(Array.from({ length: example.boxRows * example.boxCols }, (_, i) => i + 1));
    }
  });
});

describe('kids-sudoku preset', () => {
  it('8.5 × 11: a 4 × 4 section then a 6 × 6 section, easy to medium, solutions at the back, no blocking issues', () => {
    const { spec } = bookPreset('kids-sudoku')!;
    expect(spec.trim).toBe('8.5x11');
    expect(spec.solutions.include).toBe(true);
    expect(spec.sections.map((s) => (s.type === 'sudoku' ? [s.size, s.count, s.perPage, s.difficulty, s.order] : s.type))).toEqual([
      [4, 60, 4, { easy: 50, medium: 50 }, 'easiest-first'],
      [6, 60, 2, { easy: 50, medium: 50 }, 'easiest-first'],
    ]);
    const layout = layoutBook(spec);
    expect(layout.issues.filter((i) => i.severity === 'error')).toEqual([]);
    const solutions = layout.pages.filter((p) => p.kind === 'solutions');
    expect(solutions.length).toBeGreaterThan(0);
    expect(layout.pages.indexOf(solutions[0]!)).toBeGreaterThan(layout.pages.findLastIndex((p) => p.kind === 'puzzles'));
  });
});
