import { describe, expect, it } from 'vitest';
import { planImport, type ImportOptions } from './import';
import { layoutBook } from './layout';
import { defaultBookSpec, defaultSection, parseSpec, serializeSpec, type BookSpec, type WordSearchSectionSpec } from './spec';

const section = (patch: Partial<WordSearchSectionSpec>): WordSearchSectionSpec => ({ ...defaultSection('wordsearch', 's1'), words: { source: 'custom', list: ['Tiger'] }, ...patch });
const book = (patch: Partial<WordSearchSectionSpec>): BookSpec => ({ ...defaultBookSpec(), sections: [section(patch)] });
const run = (spec: BookSpec, text: string, mode: ImportOptions['mode']) => {
  const plan = planImport(spec, text, { layout: 'clues', target: 's1', mode, puzzles: 2 });
  if (!plan.ok) throw new Error(plan.message);
  return { plan, after: plan.changes[0]!.after as WordSearchSectionSpec, notes: plan.notes.join(' ') };
};

describe('importing clues drops nothing typed without saying so', () => {
  const lines = ['Tiger: cat', 'Lion: kept for later', 'a note with no colon'];

  it('keeps every clue line when adding', () => {
    const { after } = run(book({ clues: lines }), 'word,clue\nZebra,Stripes', 'add');
    expect(after.clues).toEqual([...lines, 'Zebra: Stripes']);
  });

  it('names a kept line that the import takes over', () => {
    const { after, notes } = run(book({ clues: lines }), 'word,clue\nLion,Roars', 'add');
    expect(after.clues).toEqual(['Tiger: cat', 'Lion: Roars', 'a note with no colon']);
    expect(notes).toContain('“Lion: kept for later”');
  });

  it('says which lines replacing the list removes', () => {
    const { after, notes } = run(book({ clues: lines }), 'word,clue\nZebra,Stripes', 'replace');
    expect(after.clues).toEqual(['Zebra: Stripes']);
    expect(notes).toContain('removes 3 lines from the clue box');
    for (const line of lines) expect(notes).toContain(`“${line}”`);
  });

  it('says a clue already there is not changed', () => {
    const plan = planImport(book({ clues: ['Tiger: cat'] }), 'word,clue\nTiger,New\nZebra,Stripes', { layout: 'clues', target: 's1', mode: 'add', puzzles: 2 });
    expect(plan.ok && plan.skipped[0]!.reason).toContain('its clue there is kept');
  });
});

describe('long lines survive the draft and settings file', () => {
  const long = `Tiger: ${'x'.repeat(1100)}`;

  it('keeps every clue line, and the layout names the long one', () => {
    for (const clues of [[long, 'Lion: a'], Array.from({ length: 1500 }, (_, i) => `W${i}: c`)]) {
      const parsed = parseSpec(serializeSpec(book({ clues })));
      if (!parsed.ok) throw new Error(parsed.message);
      expect((parsed.spec.sections[0] as WordSearchSectionSpec).clues).toEqual(clues);
    }
    expect(layoutBook(book({ clues: [long] })).issues.map((i) => i.message).join(' ')).toContain('1100 characters');
  });

  it('keeps a long hidden message in the draft, still reported', () => {
    const messages = ['a'.repeat(120), 'Hello'];
    const saved = serializeSpec(book({ messages }));
    const draft = parseSpec(saved);
    expect(draft.ok && (draft.spec.sections[0] as WordSearchSectionSpec).messages).toEqual(messages);
    expect(layoutBook(book({ messages })).issues.some((i) => i.path === 'sections[0].messages' && i.severity === 'error')).toBe(true);
    const file = parseSpec(saved);
    expect(file.ok && (file.spec.sections[0] as WordSearchSectionSpec).messages).toEqual(messages);
  });
});
