// @vitest-environment happy-dom
import { render } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { toolError } from '@components/generator/errors';
import { generateWordSearch } from '@lib/puzzles';
import { wordSearchPage } from '@lib/tools/wordsearch-page';
import { PdfExportError, PuzzleJobError } from '@lib/workers';
import WordSearchPreview from './WordSearchPreview';
import WordSearchSvg from './WordSearchSvg';

const words = ['Elephant', 'Giraffe', 'Zebra', 'Lion', 'Tiger', 'Monkey'];
const result = generateWordSearch({ words, size: 12, directions: ['E', 'S', 'SE', 'NE'], seed: 4 });
const options = { pageSize: 'letter', largePrint: false, title: 'Animals', credit: null } as const;

describe('WordSearchSvg', () => {
  it('draws the engine’s grid letter for letter, row by row', () => {
    const model = wordSearchPage(result, { ...options, mode: 'puzzle' });
    if (!model.ok) throw new Error(model.error);
    const { container } = render(<WordSearchSvg page={model.page} label="Word search" />);
    const texts = [...container.querySelectorAll('text')].map((t) => t.textContent);
    expect(texts[0]).toBe('Animals');
    expect(texts.slice(1, 1 + 144)).toEqual(result.grid.flat());
    expect(container.querySelector('svg')!.getAttribute('role')).toBe('img');
    expect(container.querySelector('svg')!.getAttribute('viewBox')).toBe('0 0 612 792');
  });

  it('draws every text, the credit line too, in black on a grayscale page, as the PDF does', () => {
    const model = wordSearchPage(result, { ...options, mode: 'answer' });
    if (!model.ok) throw new Error(model.error);
    const { container } = render(<WordSearchSvg page={model.page} />);
    const texts = [...container.querySelectorAll('text')];
    expect(texts.at(-1)!.textContent).toMatch(/^Made with /);
    expect(new Set(texts.map((t) => t.getAttribute('class')))).toEqual(new Set(['fill-paper-ink']));
    expect(container.querySelector('svg')!.classList).toContain('grayscale');
  });

  it('draws one answer mark per word on the answer page, and none on the puzzle page', () => {
    for (const mode of ['puzzle', 'answer'] as const) {
      const model = wordSearchPage(result, { ...options, mode });
      if (!model.ok) throw new Error(model.error);
      const { container } = render(<WordSearchSvg page={model.page} />);
      expect(container.querySelectorAll('g.stroke-paper-mark > *')).toHaveLength(mode === 'answer' ? words.length : 0);
      expect(container.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
    }
  });
});

describe('WordSearchPreview', () => {
  it('renders the sample before hydration: SVG, grid as text and the summary label', () => {
    const { container } = render(<WordSearchPreview sample={result} defaultWords={words} />);
    const svg = container.querySelector('svg[role="img"]')!;
    expect(svg.getAttribute('aria-label')).toBe(`Word search, 12 × 12 grid, 6 words: ${words.join(', ')}.`);
    const rows = [...container.querySelectorAll('details ol li')].map((li) => li.textContent!.replace(/ /g, ''));
    expect(rows).toEqual(result.grid.map((r) => r.join('')));
  });
});

describe('toolError', () => {
  const ctx = { puzzle: 'word search', seed: 42, log: false };

  it('passes engine messages through the puzzle’s own description', () => {
    const error = new PuzzleJobError({ code: 'item-failed', message: 'Item 1 ("puzzle") failed: Could not fit every word.' });
    expect(toolError(error, { ...ctx, describeEngine: (m) => ({ title: 'T', message: m }) })).toEqual({ title: 'T', message: 'Could not fit every word.' });
  });

  it('names the problem and the fix for each PDF failure, with the seed for bugs', () => {
    expect(toolError(new PdfExportError('doesnt-fit', 'Use a grid of 13 × 13 or smaller.'), ctx)).toEqual({
      title: 'The word search doesn’t fit the page',
      message: 'Use a grid of 13 × 13 or smaller.',
    });
    expect(toolError(new PdfExportError('fonts', 'offline'), ctx)?.title).toBe('The PDF fonts didn’t load');
    expect(toolError(new PdfExportError('guard', 'line too thin'), ctx)?.message).toMatch(/bug on our side.*seed 42/);
    expect(toolError(new PdfExportError('crashed', 'boom'), ctx)?.message).toMatch(/seed 42/);
  });

  it('shows nothing for a cancelled run', () => {
    expect(toolError(new DOMException('stop', 'AbortError'), ctx)).toBeNull();
  });
});
