import { describe, expect, it } from 'vitest';
import { loadWordLists } from '@lib/wordlists/catalog';
import { sampleBook } from '@lib/tools/builder';
import { runJobNow } from '@lib/workers/run-now';
import { planJobs } from './jobs';
import { layoutBook } from './layout';
import { BOOK_PRESET_IDS, bookPreset } from './presets';
import type { BookSpec } from './spec';

const wordLists = Object.fromEntries(loadWordLists().map((l) => [l.id, { title: l.title, words: l.words }]));

/** Every puzzle of the books we hand out must generate: re-run after editing the blocklist. */
describe('preset books generate every puzzle', () => {
  const books: [string, BookSpec][] = [
    ...BOOK_PRESET_IDS.map((id): [string, BookSpec] => [id, bookPreset(id)!.spec]),
    ['sample book', sampleBook()],
  ];
  it.each(books)('%s', { timeout: 180_000 }, async (_, spec) => {
    const plan = planJobs(layoutBook(spec, { wordLists }), { wordLists });
    expect(plan.issues).toEqual([]);
    const results = await runJobNow({ jobId: 'presets', bookSeed: plan.bookSeed, items: plan.items });
    expect(results.filter((r) => r.type !== 'item')).toEqual([]);
    expect(results).toHaveLength(plan.items.length);
  });
});
