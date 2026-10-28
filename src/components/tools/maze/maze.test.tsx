// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { fireEvent, render } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { generateMaze, MAZE_MIN_CELL_IN } from '@lib/puzzles';
import { mazeFacts, mazeSummary } from '@lib/tools/maze';
import { mazePage } from '@lib/tools/maze-page';
import MazePreview from './MazePreview';
import MazeSvg from './MazeSvg';

const results = [1, 2, 3, 4].map((seed) => generateMaze({ cols: 12, rows: 15, algorithm: 'backtracker', endpoints: 'corners', seed }));
const options = { pageSize: 'letter', title: 'Maze', credit: null, minCellSizeIn: MAZE_MIN_CELL_IN.adults, difficultyLabel: 'Easy' } as const;

describe('MazeSvg', () => {
  it('draws walls, Start and Finish, and the grey solution only on the answer page', () => {
    for (const mode of ['puzzle', 'answer'] as const) {
      const model = mazePage(results, { ...options, mode });
      if (!model.ok) throw new Error(model.error);
      const { container } = render(<MazeSvg page={model.page} label="Mazes" />);
      expect(container.querySelectorAll('path.stroke-paper-ink')).toHaveLength(4);
      expect(container.querySelectorAll('polygon')).toHaveLength(8);
      expect(container.querySelectorAll('polyline.stroke-paper-mark')).toHaveLength(mode === 'answer' ? 4 : 0);
      const texts = [...container.querySelectorAll('text')].map((t) => t.textContent);
      expect(texts.filter((t) => t === 'Start' || t === 'Finish')).toHaveLength(8);
      expect(texts.filter((t) => t!.startsWith('Puzzle '))).toEqual(['Puzzle 1', 'Puzzle 2', 'Puzzle 3', 'Puzzle 4']);
      expect(new Set([...container.querySelectorAll('text')].map((t) => t.getAttribute('class')))).toEqual(new Set(['fill-paper-ink']));
      const svg = container.querySelector('svg')!;
      expect(svg.getAttribute('role')).toBe('img');
      expect(svg.classList).toContain('grayscale');
    }
  });
});

describe('MazePreview', () => {
  it('renders the sample before hydration: SVG with a summary, the facts, and why there is no text version', () => {
    const { container, getByText } = render(<MazePreview sample={results.slice(0, 1)} />);
    const svg = container.querySelector('svg[role="img"]')!;
    expect(svg.getAttribute('aria-label')).toBe(mazeSummary(results.slice(0, 1), 'easy'));
    expect(getByText(mazeFacts(results[0]!))).toBeTruthy();
    expect(getByText(/no useful text version/)).toBeTruthy();
  });

  it('shows the solution page when Show solution is on', () => {
    const { container } = render(<MazePreview sample={results.slice(0, 1)} />);
    fireEvent.click(container.querySelector('#maze-show-solution')!);
    expect(container.querySelector('svg[role="img"]')!.getAttribute('aria-label')).toMatch(/^Answer page, solution drawn in grey\. /);
    expect(container.querySelectorAll('svg[role="img"] polyline')).toHaveLength(1);
  });
});

describe('maze guide FAQ', () => {
  it('states the real minimum square sizes', () => {
    const faq = readFileSync('src/content/tool-guides/maze-generator.mdx', 'utf8').split('\n---\n')[0]!;
    expect(faq).toContain(`at least ${MAZE_MIN_CELL_IN.kids} in wide`);
    expect(faq).toContain(`go down to ${MAZE_MIN_CELL_IN.adults} in`);
  });
});
