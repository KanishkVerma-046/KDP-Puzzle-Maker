import { describe, expect, it } from 'vitest';
import { generateWordSearch } from '@lib/puzzles';
import { shapeCells } from '@lib/puzzles/wordsearch/shapes';
import {
  checkWordList,
  describeEngineError,
  freeCells,
  gridAsText,
  messageProblem,
  parseWordSearchSearch,
  shapeProblem,
  WORD_SEARCH_DEFAULTS,
  wordSearchJobItem,
  wordSearchSearch,
  wordSearchSummary,
  type WordSearchMakerSettings,
} from './wordsearch';

const words = ['Tiger', 'Zebra', 'Camel', 'Otter', 'Panda'];
const own: WordSearchMakerSettings = { ...WORD_SEARCH_DEFAULTS, theme: null };
const heart: WordSearchMakerSettings = { ...own, shape: 'heart' };

describe('grid shape in the maker', () => {
  it('is a square by default: nothing in the settings, the address or the job', () => {
    expect('shape' in WORD_SEARCH_DEFAULTS).toBe(false);
    expect(wordSearchSearch(WORD_SEARCH_DEFAULTS)).toBe('?seed=2026');
    expect('shape' in parseWordSearchSearch('', [])).toBe(false);
    expect('shape' in parseWordSearchSearch('?shape=moon', [])).toBe(false);
    expect('shape' in wordSearchJobItem(own, words).options).toBe(false);
  });

  it('is in the address and the job when chosen', () => {
    expect(wordSearchSearch(heart)).toBe('?theme=&shape=heart&seed=2026');
    expect(parseWordSearchSearch('?shape=heart', []).shape).toBe('heart');
    expect(wordSearchJobItem(heart, words).options.shape).toBe('heart');
  });

  it('says when the grid or the page is too small to show it, without changing the size', () => {
    expect(shapeProblem({ ...own, size: 10 }, 25)).toBeNull();
    expect(shapeProblem(heart, 25)).toBeNull();
    expect(shapeProblem({ ...own, shape: 'star', size: 12 }, 25)).toBe('The star shape needs a grid of at least 13 × 13. Choose a larger grid size, or the square shape.');
    expect(shapeProblem({ ...own, shape: 'star', size: 13 }, 12)).toBe('This page holds at most a 12 × 12 grid with these words, and the star shape needs 13 × 13. Choose a larger page or fewer words, or the square shape.');
    // No grid fits at all: the grid size field says so already.
    expect(shapeProblem(heart, null)).toBeNull();
  });

  it('names words longer than the shape’s longest line', () => {
    const check = checkWordList(['Abcdefghijklmnop'], { size: 15, shape: 'heart', directions: ['E', 'S'] });
    expect(check.errors[0]!.message).toBe('“Abcdefghijklmnop” has 16 letters, too long for a 15 × 15 heart grid, whose longest line holds 15.');
    const diagonal = checkWordList(['Abcdefghijklmn'], { size: 15, shape: 'diamond', directions: ['SE'] });
    expect(diagonal.errors[0]!.message).toMatch(/diamond grid, whose longest line holds \d+\./);
  });

  it('counts the shape’s cells for a hidden message', () => {
    const s = { ...heart, size: 11, message: 'a'.repeat(shapeCells('heart', 11) + 1) };
    expect(messageProblem(s, words)).toContain(`more than the ${shapeCells('heart', 11)} cells of a 11 × 11 heart grid`);
    const result = generateWordSearch({ words, size: 11, shape: 'heart', directions: ['E'], seed: 1 });
    const used = new Set(result.placements.flatMap((p) => p.cells.map((c) => `${c.row},${c.col}`))).size;
    expect(freeCells(result)).toBe(shapeCells('heart', 11) - used);
  });

  it('describes the shape to screen readers and in the text grid', () => {
    const result = generateWordSearch({ words, size: 11, shape: 'heart', directions: ['E'], seed: 1 });
    expect(wordSearchSummary(result)).toContain('Word search, 11 × 11 heart-shaped grid, 5 words');
    const rows = gridAsText(result.grid);
    // Cells outside the shape stay as blanks, so the columns still line up.
    expect(new Set(rows.map((r) => r.length)).size).toBe(1);
    expect(rows[0]).toMatch(/^ /);
  });

  it('keeps the shape in a “didn’t fit” message', () => {
    const many = Array.from({ length: 24 }, (_, i) => `WORDNUMB${String.fromCharCode(65 + i)}`);
    let message = '';
    try {
      generateWordSearch({ words: many, size: 13, shape: 'star', directions: ['E', 'S'], seed: 1 });
    } catch (e) {
      message = (e as Error).message;
    }
    const text = describeEngineError(message, { size: 13, shape: 'star' });
    expect(text.title).toMatch(/words don’t fit a 13 × 13 star grid/);
    expect(text.message).toBe('Try a larger grid, remove some words, choose the square shape, or press New puzzle for another layout.');
    expect(text.words.length).toBeGreaterThan(1);
  });
});
