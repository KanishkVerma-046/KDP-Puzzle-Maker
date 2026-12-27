import { describe, expect, it } from 'vitest';
import { generateWordSearch } from '@lib/puzzles';
import { SHAPE_IDS, SHAPE_MIN_SIZE, SHAPE_MIN_THEME_WORDS, shapeCells } from '@lib/puzzles/wordsearch/shapes';
import { loadWordLists } from '@lib/wordlists/catalog';
import { runJob } from '@lib/workers/run-job';
import {
  checkWordList,
  describeEngineError,
  freeCells,
  gridAsText,
  longestLine,
  themeWords,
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

describe('a theme puzzle in a shape', () => {
  const themes = loadWordLists();
  const cases = themes.flatMap((t) => SHAPE_IDS.map((shape) => [t.id, shape, t.words] as const));

  // Through the worker's job runner, which gives a puzzle another seed when its filler can't be cleaned.
  it.each(cases)('can always be made: %s, %s, at the smallest size and above', { timeout: 120_000 }, async (theme, shape, list) => {
    for (const size of [SHAPE_MIN_SIZE[shape], 15]) {
      for (let seed = 1; seed <= (theme === 'nostalgia' ? 5 : 1); seed++) {
        const s: WordSearchMakerSettings = { ...WORD_SEARCH_DEFAULTS, theme, shape, size, seed };
        const item = wordSearchJobItem(s, themeWords([...list], longestLine(s)));
        const failed: string[] = [];
        let placed = 0;
        await runJob(
          { jobId: 'maker', bookSeed: seed, items: [item] },
          (e) => {
            if (e.type === 'item-error') failed.push(e.message);
            if (e.type === 'item' && e.kind === 'wordsearch') placed = e.result.placements.length;
          },
          () => false,
        );
        expect(failed, `size ${size}, seed ${seed}`).toEqual([]);
        expect(placed).toBeGreaterThanOrEqual(SHAPE_MIN_THEME_WORDS);
      }
    }
  });

  it('keeps the square’s word counts as they were', () => {
    const list = themes.find((t) => t.id === 'nostalgia')!.words;
    const { options } = wordSearchJobItem({ ...WORD_SEARCH_DEFAULTS, theme: 'nostalgia' }, [...list]);
    expect(Math.min(...options.fallbackWordCounts!)).toBeGreaterThanOrEqual(8);
  });
});
