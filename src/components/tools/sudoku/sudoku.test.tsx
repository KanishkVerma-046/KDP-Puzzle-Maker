// @vitest-environment happy-dom
import { fireEvent, render } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { generateSudoku } from '@lib/puzzles';
import { sudokuPage } from '@lib/tools/sudoku-page';
import { SUDOKU_DEFAULTS } from '@lib/tools/sudoku';
import SudokuPreview from './SudokuPreview';
import SudokuSettings from './SudokuSettings';
import SudokuSvg from './SudokuSvg';
import { settings } from './state';

const results = [1, 2, 3, 4].map((seed) => generateSudoku({ difficulty: 'hard', seed }));
const options = { pageSize: 'letter', largePrint: false, title: 'Sudoku', credit: null } as const;

describe('SudokuSvg', () => {
  it('draws the givens, puzzle by puzzle, with the answers in the answer grey', () => {
    for (const mode of ['puzzle', 'answer'] as const) {
      const model = sudokuPage(results, { ...options, mode });
      if (!model.ok) throw new Error(model.error);
      const { container } = render(<SudokuSvg page={model.page} label="Sudoku" />);
      const digits = [...container.querySelectorAll('text')].filter((t) => /^[1-9]$/.test(t.textContent!));
      expect(digits.map((t) => Number(t.textContent))).toEqual(results.flatMap((r) => (mode === 'answer' ? r.solution : r.puzzle.filter(Boolean))));
      const grey = digits.filter((t) => t.getAttribute('class') === 'fill-paper-mark');
      expect(grey).toHaveLength(mode === 'answer' ? results.reduce((n, r) => n + 81 - r.rating.clueCount, 0) : 0);
      expect(container.querySelectorAll('rect[stroke-width]')).toHaveLength(4);
      expect(container.querySelector('svg')!.getAttribute('role')).toBe('img');
      const credit = [...container.querySelectorAll('text')].at(-1)!;
      expect(credit.textContent).toMatch(/^Made with /);
      expect(credit.getAttribute('class')).toBe('fill-paper-ink');
      expect(container.querySelector('svg')!.classList).toContain('grayscale');
    }
  });
});

describe('SudokuPreview', () => {
  it('renders the sample before hydration: SVG with a summary, techniques, and the grids as text', () => {
    const { container, getByText } = render(<SudokuPreview sample={results.slice(0, 1)} />);
    const svg = container.querySelector('svg[role="img"]')!;
    expect(svg.getAttribute('aria-label')).toBe(`One hard sudoku: ${results[0]!.rating.clueCount} clues.`);
    expect(getByText(/Hardest step:/).textContent).toMatch(/Techniques used, easiest first: Hidden single/);
    const rows = [...container.querySelectorAll('details ol li')].map((li) => li.textContent);
    expect(rows).toHaveLength(9);
    expect(rows.join(' ').replaceAll(' ', '').replaceAll('.', '0')).toBe(results[0]!.puzzle.join(''));
  });

  it('shows the solution page when Show solution is on', () => {
    const { container } = render(<SudokuPreview sample={results.slice(0, 1)} />);
    fireEvent.click(container.querySelector('#sudoku-show-solution')!);
    expect(container.querySelector('svg[role="img"]')!.getAttribute('aria-label')).toMatch(/^Answer page\. /);
  });
});

describe('grid size (T20b)', () => {
  it('offers easy and medium for 6 × 6 and 4 × 4, and turns hard into medium', () => {
    settings.value = { ...SUDOKU_DEFAULTS, difficulty: 'hard' };
    const { container } = render(<SudokuSettings />);
    const levels = () => [...container.querySelectorAll<HTMLInputElement>('input[name="sudoku-level"]')].map((i) => i.value);
    expect(levels()).toEqual(['easy', 'medium', 'hard', 'expert']);
    const sizes = [...container.querySelectorAll<HTMLInputElement>('input[name="sudoku-size"]')];
    expect(sizes.map((i) => i.value)).toEqual(['9', '6', '4']);
    fireEvent.click(sizes[2]!);
    expect(settings.value).toMatchObject({ size: 4, difficulty: 'medium' });
    expect(levels()).toEqual(['easy', 'medium']);
    settings.value = SUDOKU_DEFAULTS;
  });
});

