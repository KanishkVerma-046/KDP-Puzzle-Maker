import { afterEach, describe, expect, it, vi } from 'vitest';
import { PdfExportError, PuzzleJobError } from '@lib/workers';
import { toolError } from './errors';

/* The book export's errors through the shared mapping: plain titles, the failing puzzle and its seed. */

const context = { puzzle: 'book', seed: 2026 };

describe('toolError for book exports', () => {
  afterEach(() => vi.restoreAllMocks());

  it('lists the blocking issues', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = new PdfExportError('blocked', 'This book can’t be made yet: A. B.', {
      issues: [
        { code: 'page-count-too-low', severity: 'error', message: 'Page count 12 is below the minimum of 24.' },
        { code: 'puzzles-dont-fit', severity: 'error', message: 'Section 1 (Sudoku): 4 per page doesn’t fit.', section: 0 },
      ],
    });
    expect(toolError(error, context)).toEqual({
      title: 'This book can’t be made yet',
      message: 'Fix these first:',
      items: ['Page count 12 is below the minimum of 24.', 'Section 1 (Sudoku): 4 per page doesn’t fit.'],
    });
  });

  it('names a puzzle the engine couldn’t make, and logs its own seed', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = new PdfExportError('engine', 'Could not place "ZEBRA".', { puzzle: { label: 's1-p4', seed: 99, shown: 'Section 1 (Word Search), puzzle 4' } });
    const shown = toolError(error, context)!;
    expect(shown.title).toBe('A puzzle couldn’t be made');
    expect(shown.message).toBe('Section 1 (Word Search), puzzle 4 (seed 99): Could not place “ZEBRA”. Change the book’s seed or that section’s settings.');
    expect(warn.mock.calls[0]!.join(' ')).toContain('(s1-p4), seed 99');
  });

  it('says what to do about a word search that kept hiding a blocked word, never naming it', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = new PdfExportError('filler', 'Could not keep a blocked word from appearing more than once in a 15×15 grid.', {
      puzzle: { label: 's1-p24', seed: 99, shown: 'Puzzle 24', section: 'Section 1 (Large Print)' },
    });
    expect(toolError(error, context)).toEqual({
      title: 'Section 1 (Large Print): a puzzle couldn’t be made',
      message: 'Puzzle 24 kept hiding a word we keep out of puzzles. Press “New puzzles for this section” to try different puzzles, or use a bigger grid.',
    });
    expect(warn.mock.calls[0]!.join(' ')).toContain('(s1-p24), seed 99');
  });

  it('treats a guard error in a puzzle as a bug, with both seeds', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const error = new PdfExportError('guard', 'Line 0.5 pt is under 0.75 pt.', { puzzle: { label: 's2-p3', seed: 7, shown: 'Puzzle 9' } });
    expect(toolError(error, context)!.message).toMatch(/bug on our side, in Puzzle 9 \(seed 7\).*seed 7 \(book seed 2026\)/);
    expect(log).toHaveBeenCalledOnce();
  });

  it('shows nothing for a cancelled export', () => {
    expect(toolError(new PdfExportError('cancelled', 'Cancelled.'), context)).toBeNull();
    expect(toolError(new DOMException('Stopped', 'AbortError'), context)).toBeNull();
  });
});

describe('toolError for a maker', () => {
  it('says to press New puzzle when the filler kept hiding a blocked word', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = new PuzzleJobError({ code: 'filler', message: 'Could not keep a blocked word from appearing more than once in a 15×15 grid.', index: 0, label: 'puzzle' });
    expect(toolError(error, { puzzle: 'word search', seed: 7 })).toEqual({
      title: 'This word search can’t be made',
      message: 'This puzzle kept hiding a word we keep out of puzzles. Press “New puzzle” to try again.',
    });
    vi.restoreAllMocks();
  });
});
