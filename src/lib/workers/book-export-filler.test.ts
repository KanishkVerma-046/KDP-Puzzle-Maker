import { describe, expect, it, vi } from 'vitest';
import type { Job, JobEvent } from './protocol';
import { SMALL_BOOK } from './__tests__/books';
import { BookExportError, exportBookBytes } from './book-export';

/*
 * A word search whose filler kept spelling a blocked word from every seed: the export names
 * it by its printed label and section. runJob is stubbed, since no real list fails every seed.
 */
vi.mock('./run-job', () => ({
  runJob: async (job: Job, emit: (event: JobEvent) => void) => {
    const index = job.items.findIndex((item) => item.label === 's1-p3');
    const message = 'Could not keep a blocked word from appearing more than once in a 15×15 grid.';
    emit({ type: 'item-error', index, label: 's1-p3', kind: 'wordsearch', seed: 5, code: 'filler', message });
    emit({ type: 'fatal', code: 'filler', message, index, label: 's1-p3' });
  },
}));

const run = async (spec: unknown): Promise<BookExportError> => {
  try {
    await exportBookBytes({ spec, wordLists: {}, creationDate: '2026-01-01' }, { loadFonts: async () => ({}) });
  } catch (error) {
    expect(error).toBeInstanceOf(BookExportError);
    return error as BookExportError;
  }
  throw new Error('expected a refusal');
};

const custom = { source: 'custom', list: ['LION', 'TIGER', 'ZEBRA', 'HIPPO', 'RHINO', 'MONKEY', 'GIRAFFE', 'CAMEL', 'OTTER', 'BEAVER', 'HORSE', 'SHEEP', 'GOAT', 'MOUSE', 'EAGLE', 'SNAKE'] };

describe('a filler failure in a book', () => {
  it('names the puzzle as printed, with its section', async () => {
    const spec = { ...SMALL_BOOK, sections: [{ ...SMALL_BOOK.sections[0]!, words: custom }, ...SMALL_BOOK.sections.slice(1)] };
    const error = await run(spec);
    expect(error.code).toBe('filler');
    expect(error.details.puzzle).toEqual({ label: 's1-p3', seed: 5, shown: 'Puzzle 3', section: 'Section 1 (Word Search)' });
  });

  it('uses the section’s own label with per-section numbering', async () => {
    const spec = { ...SMALL_BOOK, numbering: 'per-section', sections: [{ ...SMALL_BOOK.sections[0]!, title: 'Animals', words: custom }, ...SMALL_BOOK.sections.slice(1)] };
    const error = await run(spec);
    expect(error.details.puzzle).toMatchObject({ shown: 'Animals 3', section: 'Section 1 (Animals)' });
  });
});
