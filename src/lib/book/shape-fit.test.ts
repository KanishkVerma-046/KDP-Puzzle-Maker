import { describe, expect, it } from 'vitest';
import { loadWordLists } from '@lib/wordlists/catalog';
import { runJob } from '@lib/workers/run-job';
import type { JobResult } from '@lib/workers/client';
import { planJobs } from './jobs';
import { layoutBook } from './layout';
import { shapeChecks, shapeIssues, type ShapeOutcome } from './shape-fit';
import { defaultBookSpec, defaultSection, type BookSpec, type SectionSpec } from './spec';

const wordLists = Object.fromEntries(loadWordLists().map((l) => [l.id, { title: l.title, words: l.words }]));
const LONG = ['Butterfly', 'Crocodile', 'Porcupine', 'Alligator', 'Chameleon', 'Armadillo', 'Partridge', 'Barracuda', 'Jellyfish', 'Salamander', 'Rhinoceros', 'Chimpanzee'];

const book = (section: Partial<SectionSpec>): BookSpec => ({
  ...defaultBookSpec(),
  sections: [{ ...defaultSection('wordsearch', 's1'), count: 24, gridSize: 13, wordsPerPuzzle: 12, shape: 'star', ...section } as SectionSpec],
});

async function check(spec: BookSpec) {
  const layout = layoutBook(spec, { wordLists });
  const checks = shapeChecks(layout, planJobs(layout, { wordLists }));
  const results: JobResult[] = [];
  await runJob({ jobId: 'c', bookSeed: layout.spec.seed, items: checks.map((c) => c.item), onItemError: 'continue' }, (e) => void ((e.type === 'item' || e.type === 'item-error') && (results[e.index] = e)), () => false);
  const outcomes: ShapeOutcome[] = results.map((r) => (r.type === 'item' && r.kind === 'wordsearch' ? { placed: r.result.placements.length } : { failed: (r as { message: string }).message }));
  return { checks, issues: shapeIssues(layout.spec, checks, outcomes) };
}

describe('what shaped word search puzzles actually hold', () => {
  it('has nothing to check in a square book', async () => {
    expect((await check(book({ shape: undefined }))).checks).toEqual([]);
  });

  it('names every one of the seller’s own puzzles that can’t take its words, at the words per puzzle', async () => {
    const { issues } = await check(book({ words: { source: 'custom', list: LONG } }));
    const [issue] = issues;
    expect(issues).toHaveLength(1);
    expect(issue).toMatchObject({ code: 'shape-words', severity: 'error', section: 0, path: 'sections[0].wordsPerPuzzle' });
    expect(issue!.message).toContain('puzzles 1–24 can’t fit their words in a 13 × 13 star grid');
    expect(issue!.message).toMatch(/Puzzle 1 has no room for \w+/);
    expect(issue!.message).toContain('Use fewer words per puzzle, a larger grid or the square shape.');
  });

  it('says how many theme puzzles take fewer words, and never refuses them', async () => {
    const { issues } = await check(book({ words: { source: 'themes', themes: ['nostalgia'] } }));
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ code: 'shape-fewer', severity: 'note', path: 'sections[0].wordsPerPuzzle' });
    expect(issues[0]!.message).toMatch(/\d+ of 24 puzzles take fewer than 12 words so they fit the star shape \(the fewest takes \d+\)\./);
  });

  it('says nothing when every puzzle holds all its words', async () => {
    expect((await check(book({ shape: 'heart', gridSize: 20, wordsPerPuzzle: 8, words: { source: 'themes', themes: ['animals'] } }))).issues).toEqual([]);
  });

  it('never ships a token word list: a theme puzzle holds five words or more, or is refused', async () => {
    const spec = book({ gridSize: 13, wordsPerPuzzle: 12, words: { source: 'themes', themes: ['nostalgia'] } });
    const layout = layoutBook(spec, { wordLists });
    const checks = shapeChecks(layout, planJobs(layout, { wordLists }));
    const results: JobResult[] = [];
    await runJob({ jobId: 'f', bookSeed: layout.spec.seed, items: checks.map((c) => c.item), onItemError: 'continue' }, (e) => void ((e.type === 'item' || e.type === 'item-error') && (results[e.index] = e)), () => false);
    for (const r of results) expect(r.type === 'item' && r.kind === 'wordsearch' && r.result.placements.length).toBeGreaterThanOrEqual(5);

    const [issue] = shapeIssues(layout.spec, checks, checks.map((c) => (c.index < 2 ? { failed: 'no room' } : { placed: 12 })));
    expect(issue).toMatchObject({ code: 'shape-words', severity: 'error', path: 'sections[0].gridSize' });
    expect(issue!.message).toContain('puzzles 1 and 2 can’t fit even 5 of their theme’s words in a 13 × 13 star grid. Use a larger grid, another theme or the square shape.');
  });
});
