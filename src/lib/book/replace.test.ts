import { describe, expect, it } from 'vitest';
import { loadWordLists } from '@lib/wordlists/catalog';
import type { PuzzleItem } from '@lib/workers/protocol';
import { runJobNow } from '@lib/workers/run-now';
import { bookOrder, planJobs, type BookJobPlan } from './jobs';
import { applyImport, planImport, undoBlocked } from './import';
import { layoutBook } from './layout';
import { findTake, popTake, puzzleFingerprint, pushTake } from './replace';
import { defaultBookSpec, defaultSection, parseSpec, serializeSpec, validateBookSpec, type BookSpec, type SectionSpec } from './spec';

const wordLists = Object.fromEntries(loadWordLists().map((list) => [list.id, list]));
const book = (sections: SectionSpec[], patch: Partial<BookSpec> = {}): BookSpec => ({ ...defaultBookSpec(), seed: 77, ...patch, sections });
const plan = (spec: BookSpec) => planJobs(layoutBook(spec, { wordLists }), { wordLists });
const run = async (jobs: BookJobPlan) => (await runJobNow({ jobId: 't', bookSeed: jobs.bookSeed, items: jobs.items })) as PuzzleItem[];
const make = (seed: number) => async (items: BookJobPlan['items']) => (await runJobNow({ jobId: 'f', bookSeed: seed, items })) as PuzzleItem[];

const WS = { ...defaultSection('wordsearch', 's1'), count: 6, words: { source: 'themes' as const, themes: ['animals', 'ocean'] } };
const SU = { ...defaultSection('sudoku', 's2'), count: 8, difficulty: { easy: 50, hard: 50 }, order: 'easiest-first' as const };
const MZ = { ...defaultSection('maze', 's3'), count: 4 };

/** The book with puzzle `number` (generation order, from 1) of section `s` replaced. */
async function replaced(spec: BookSpec, s: number, number: number): Promise<BookSpec> {
  const jobs = plan(spec);
  const k = jobs.sections[s]!.first + number - 1;
  const current = (await run(jobs))[k]!;
  const found = await findTake(spec, jobs, k, current, make(jobs.bookSeed));
  if (!found) throw new Error('no replacement');
  return { ...spec, sections: spec.sections.map((section, i) => (i === s ? pushTake(section, number, found.of, found.take) : section)) };
}

const text = (item: PuzzleItem) => JSON.stringify(item.result);
/** The labels of the items whose results differ. */
const changed = (a: PuzzleItem[], b: PuzzleItem[]) => a.filter((item, i) => text(item) !== text(b[i]!)).map((item) => item.label);

describe('replacing one puzzle', () => {
  it('leaves a book that never used it exactly as before', () => {
    const spec = book([WS, SU, MZ]);
    expect(serializeSpec(spec)).not.toContain('replaced');
    expect(validateBookSpec(spec).spec.sections.every((s) => !('replaced' in s))).toBe(true);
    expect(plan(spec).items.every((item) => !('take' in item))).toBe(true);
  });

  it.each([
    ['word search', 0, 2, 's1-p2'],
    ['easiest-first sudoku', 1, 3, 's2-p3'],
    ['maze', 2, 4, 's3-p4'],
  ])('changes exactly one %s and keeps every position', async (_, s, number, label) => {
    const spec = book([WS, SU, MZ]);
    const next = await replaced(spec, s, number);
    const [a, b] = [await run(plan(spec)), await run(plan(next))];
    expect(changed(a, b)).toEqual([label]);
    expect(bookOrder(plan(next), b)).toEqual(bookOrder(plan(spec), a));
  });

  it.each([4, 6] as const)('changes one sudoku of size %i only, with an answer no other puzzle has', async (size) => {
    const small = { ...defaultSection('sudoku', 's1'), size, count: 60, difficulty: { easy: 50, medium: 50 }, order: 'easiest-first' as const };
    const spec = book([small, { ...small, id: 's2', count: 20 }]);
    let next = await replaced(spec, 0, 1);
    next = await replaced(next, 0, 2);
    next = await replaced(next, 1, 20);
    const [a, b] = [await run(plan(spec)), await run(plan(next))];
    expect(changed(a, b)).toEqual(['s1-p1', 's1-p2', 's2-p20']);
    const solutions = (items: PuzzleItem[]) => items.map((i) => (i.kind === 'sudoku' ? i.result.solution.join('') : ''));
    for (const i of [0, 1, 79]) {
      expect(solutions(b).filter((x) => x === solutions(b)[i])).toHaveLength(1);
      // Nor any original's, so undoing another replacement can't make two alike.
      expect(solutions(a)).not.toContain(solutions(b)[i]);
    }
  });

  it('gives the same replacement every time, and another one when asked again', async () => {
    const spec = book([WS]);
    const once = await replaced(spec, 0, 1);
    expect(await replaced(spec, 0, 1)).toEqual(once);
    const twice = await replaced(once, 0, 1);
    const results = [await run(plan(spec)), await run(plan(once)), await run(plan(twice))];
    expect(new Set(results.map((r) => text(r[0]!))).size).toBe(3);
    // Undo goes back one step at a time, then to the original book.
    const of = twice.sections[0]!.replaced![0]!.of;
    const back = { ...twice, sections: [popTake(twice.sections[0]!, 1, of)] };
    expect(back).toEqual(once);
    expect(serializeSpec({ ...back, sections: [popTake(back.sections[0]!, 1, of)] })).toBe(serializeSpec(spec));
    expect(popTake(spec.sections[0]!, 1, of)).toBe(spec.sections[0]);
  });

  it('never applies to a different puzzle', async () => {
    const spec = await replaced(await replaced(await replaced(book([WS, SU, MZ]), 0, 6), 1, 8), 2, 4);
    const takes = (s: BookSpec) => plan(s).items.filter((item) => item.take !== undefined).map((item) => item.label);
    expect(takes(spec)).toHaveLength(3);
    const patch = (i: number, p: Partial<SectionSpec>) => ({ ...spec, sections: spec.sections.map((s, j) => (j === i ? ({ ...s, ...p } as SectionSpec) : s)) });
    expect(takes(patch(0, { count: 5 }))).toHaveLength(2);
    expect(takes(patch(0, { gridSize: 16 } as never))).toHaveLength(2);
    expect(takes(patch(2, { size: { cols: 9, rows: 9 } } as never))).toHaveLength(2);
    expect(takes(patch(1, { variant: 1 }))).toHaveLength(2);
    expect(takes({ ...spec, seed: 78 })).toEqual([]);
    expect(takes({ ...spec, sections: spec.sections.slice(1) })).toHaveLength(2);
    // Changing back brings it back; a setting that doesn't remake the puzzle keeps it.
    expect(takes(patch(0, { perPage: 2 }))).toHaveLength(3);
    for (const s of [patch(0, { count: 5 }), patch(1, { variant: 1 }), { ...spec, seed: 78 }]) expect(validateBookSpec(s).issues).toEqual([]);
  });

  it('keeps the choice in a settings file, and refuses a broken one', async () => {
    const spec = await replaced(book([WS]), 0, 3);
    const parsed = parseSpec(serializeSpec(spec));
    expect(parsed).toEqual({ ok: true, spec: validateBookSpec(spec).spec });
    expect(parsed.ok && parsed.spec.sections[0]!.replaced).toEqual([{ puzzle: 3, of: expect.any(String), takes: [1] }]);
    for (const bad of [5, [{ puzzle: 0, of: 'a', takes: [1] }], [{ puzzle: 1, of: 'a', takes: [] }], [{ puzzle: 1, of: 'A!', takes: [1] }], [{ puzzle: 1, of: 'a', takes: [1.5] }], [{ puzzle: 1, of: 'a', takes: [1] }, { puzzle: 1, of: 'a', takes: [2] }]]) {
      const raw = { ...spec, sections: [{ ...WS, replaced: bad }] };
      expect(parseSpec(JSON.stringify(raw)).ok).toBe(false);
      expect(validateBookSpec(raw).spec.sections[0]!.replaced).toBeUndefined();
    }
  });

  it('pins the fingerprint, which saved files depend on', () => {
    const jobs = plan(book([MZ]));
    expect(puzzleFingerprint(jobs, 0)).toBe('7bvvdfymyj');
  });
});

describe('an imported section', () => {
  it('does not copy the replaced puzzles of the section it takes its settings from', () => {
    const spec = book([{ ...WS, replaced: [{ puzzle: 1, of: 'abc', takes: [1] }] }]);
    const result = planImport(spec, 'theme,word\nZoo,lion\nZoo,tiger\nZoo,zebra\nZoo,monkey\nZoo,giraffe', { layout: 'themes', target: 'new', mode: 'add', puzzles: 3 });
    expect(result.ok && result.changes.map((c) => c.after.replaced)).toEqual([undefined]);
  });
});

describe('undoing an import', () => {
  it('is withdrawn once a puzzle made from the imported words has been replaced', () => {
    const before = book([WS]);
    const planned = planImport(before, 'lion, tiger, zebra, monkey, giraffe', { layout: 'list', target: 's1', mode: 'replace', puzzles: 6 });
    if (!planned.ok) throw new Error(planned.message);
    const applied = applyImport(before, planned);
    expect(undoBlocked(applied, before, applied)).toBe(false);
    const after = { ...applied, sections: [pushTake(applied.sections[0]!, 1, 'abc', 1)] };
    expect(undoBlocked(after, before, applied)).toBe(true);
  });
});

describe('a replacement and the rest of the book', () => {
  const small = (id: string, size: 4 | 6, count = 24) => ({ ...defaultSection('sudoku', id), title: id, size, count, difficulty: 'easy' as const });
  const made = (items: PuzzleItem[], label: string) => text(items.find((i) => i.label === label)!);

  it.each([4, 6] as const)('stays through anything done to other sections (size %i)', async (size) => {
    const spec = await replaced(book([small('s1', size), small('s2', size)], { seed: 3 }), 0, 1);
    const kept = made(await run(plan(spec)), 's1-p1');
    const [a, b] = spec.sections as [SectionSpec, SectionSpec];
    const actions: SectionSpec[][] = [
      [a, { ...b, variant: 1 }],
      [b, a],
      [a],
      [a, { ...b, count: 40 }],
      [a, b, small('s3', size)],
      [small('s3', size), a, b],
    ];
    for (const sections of actions) {
      const jobs = plan({ ...spec, sections });
      expect(jobs.items.find((i) => i.label === 's1-p1')!.take).toBe(1);
      expect(made(await run(jobs), 's1-p1')).toBe(kept);
    }
  });

  it('keeps every answer of a 4 × 4 section different when puzzles are added later', async () => {
    let spec = book([small('s1', 4)], { seed: 3 });
    for (const number of [1, 2, 3]) spec = await replaced(spec, 0, number);
    const items = await run(plan({ ...spec, sections: [{ ...spec.sections[0]!, count: 280 }] }));
    expect(new Set(items.map((i) => (i.kind === 'sudoku' ? i.result.solution.join('') : ''))).size).toBe(280);
  });

  it('finds a different answer for many replacements in one 4 × 4 section', async () => {
    let spec = book([small('s1', 4, 8)], { seed: 3 });
    for (let i = 0; i < 70; i++) spec = await replaced(spec, 0, 1);
    for (const number of [2, 3]) spec = await replaced(spec, 0, number);
    const items = await run(plan(spec));
    expect(new Set(items.map((i) => (i.kind === 'sudoku' ? i.result.solution.join('') : ''))).size).toBe(8);
  });
});

describe('4 × 4 answers', () => {
  const four = (count: number, id = 's1', difficulty: unknown = 'easy') => ({ ...defaultSection('sudoku', id), size: 4, count, difficulty }) as SectionSpec;
  const answers = (items: PuzzleItem[]) => items.map((i) => (i.kind === 'sudoku' ? i.result.solution.join('') : ''));
  const distinct = async (spec: BookSpec) => {
    const items = await run(plan(spec));
    expect(new Set(answers(items)).size).toBe(items.length);
    return items;
  };

  it('stay different when a lapsed replacement comes back', async () => {
    const mix = { easy: 70, medium: 30 };
    const count = (spec: BookSpec, n: number): BookSpec => ({ ...spec, sections: [{ ...spec.sections[0]!, count: n }] });
    let spec = await replaced(book([four(8, 's1', mix)], { seed: 3 }), 0, 2);
    spec = count(await replaced(count(spec, 9), 0, 1), 8);
    expect(plan(spec).items.filter((i) => i.take !== undefined)).toHaveLength(2);
    await distinct(spec);
  });

  it('are never repeated by a section raised after replacements: those give way to the originals', async () => {
    let spec = book([four(24)], { seed: 3 });
    for (const number of [1, 2, 3]) spec = await replaced(spec, 0, number);
    for (const [count, kept] of [[285, 3], [286, 2], [287, 1], [288, 0]] as const) {
      const raised = { ...spec, sections: [{ ...spec.sections[0]!, count }] };
      expect(plan(raised).items.filter((i) => i.take !== undefined)).toHaveLength(kept);
      await distinct(raised);
    }
  });

  it('leave no new puzzle for a full section', async () => {
    const spec = book([four(288)], { seed: 3 });
    const jobs = plan(spec);
    expect(await findTake(spec, jobs, 0, (await run(jobs))[0]!, make(jobs.bookSeed))).toBeNull();
  });

  it('may match another section’s, so two large sections can still be changed', async () => {
    const spec = await replaced(book([four(200), four(200, 's2')], { seed: 3 }), 0, 1);
    expect(plan(spec).items.filter((i) => i.take !== undefined)).toHaveLength(1);
  });
});
