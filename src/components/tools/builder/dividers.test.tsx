// @vitest-environment happy-dom
import { act, fireEvent, render } from '@testing-library/preact';
import { describe, expect, it, vi } from 'vitest';
import { defaultBookSpec, defaultSection, type BookSpec } from '@lib/book/spec';
import { SAMPLE_THEMES } from '@lib/tools/builder';
import { loadWordLists, wordListIndex } from '@lib/wordlists/catalog';
import BookBuilder from './BookBuilder';
import { LAYOUT_DELAY_MS, state } from './state';

const lists = loadWordLists();
const initialLists = Object.fromEntries(SAMPLE_THEMES.map((id) => [id, lists.find((l) => l.id === id)!]));

// The island keeps module state, so this file walks through one visit in order.
describe('section title pages (R12)', () => {
  vi.useFakeTimers();
  render(<BookBuilder themes={wordListIndex()} initialLists={initialLists} buildYear={2026} />);
  const settle = () => act(async () => void vi.advanceTimersByTime(LAYOUT_DELAY_MS + 10));
  const byId = (id: string) => document.getElementById(id) as HTMLInputElement | null;
  const toggle = () => byId('builder-divider-pages')!;

  it('is off at first, with no line fields', () => {
    expect(toggle().checked).toBe(false);
    expect(byId('builder-s1-divider-line')).toBeNull();
  });

  it('adds a title page per section and a line field on each card', async () => {
    const pages = state.layout.value!.pageCount;
    fireEvent.click(toggle());
    await settle();
    expect(state.spec.value.dividerPages).toBe(true);
    expect(state.layout.value!.pages.filter((p) => p.kind === 'divider')).toHaveLength(2);
    expect(state.layout.value!.pageCount).toBeGreaterThan(pages);
    const line = byId('builder-s1-divider-line')!;
    expect(document.querySelector(`label[for="${line.id}"]`)?.textContent).toContain('Line on the title page');
  });

  it('keeps a typed line, and drops the field from the book when cleared', async () => {
    fireEvent.input(byId('builder-s1-divider-line')!, { target: { value: 'Take your time.' } });
    await settle();
    expect(state.spec.value.sections[0]!.dividerLine).toBe('Take your time.');
    fireEvent.input(byId('builder-s1-divider-line')!, { target: { value: '' } });
    await settle();
    expect('dividerLine' in state.spec.value.sections[0]!).toBe(false);
  });

  it('shows a character the fonts can’t print by its field', async () => {
    fireEvent.input(byId('builder-s2-divider-line')!, { target: { value: 'Go 🚀' } });
    await settle();
    const line = byId('builder-s2-divider-line')!;
    expect(line.getAttribute('aria-invalid')).toBe('true');
    expect(document.body.textContent).toContain('the line on its title page has “🚀”');
  });

  it('turns off again without a trace', async () => {
    fireEvent.input(byId('builder-s2-divider-line')!, { target: { value: '' } });
    fireEvent.click(toggle());
    await settle();
    expect('dividerPages' in state.spec.value).toBe(false);
    expect(byId('builder-s1-divider-line')).toBeNull();
  });

  const words = (count: number, gridSize: number) => ({ ...defaultSection('wordsearch', 's1'), count, gridSize });
  const maze = (id: string, count: number, cols: number, rows: number) => ({ ...defaultSection('maze', id), count, size: { cols, rows } });
  const open = async (patch: Partial<BookSpec>) => {
    state.update({ ...defaultBookSpec(), ...patch });
    await settle();
    return state.spec.value;
  };
  const flip = async () => {
    fireEvent.click(toggle());
    await settle();
  };
  const errors = () => state.layout.value!.issues.filter((i) => i.severity === 'error');

  it.each<[string, Partial<BookSpec>]>([
    ['word searches and mazes, 6 × 9', { trim: '6x9', solutions: { include: true, perPage: 9 }, sections: [words(124, 10), maze('s2', 4, 12, 14)] }],
    ['large print, 8 × 10', { trim: '8x10', largePrint: true, solutions: { include: true, perPage: 4 }, sections: [words(110, 12), maze('s2', 4, 17, 16)] }],
    ['one large print section', { largePrint: true, solutions: { include: true, perPage: 4 }, sections: [words(116, 13)] }],
    ['mazes only', { trim: '6x9', solutions: { include: true, perPage: 4 }, sections: [maze('s1', 116, 12, 14)] }],
  ])('changes nothing but the switch, on and off (%s)', async (_, patch) => {
    const before = await open(patch);
    expect(errors()).toEqual([]);
    await flip();
    expect(state.spec.value).toEqual({ ...before, dividerPages: true });
    for (const issue of errors()) expect(issue.message).toContain('section title pages');
    // Any later change leaves them alone too.
    state.update({ title: 'Another title' });
    await settle();
    expect(state.spec.value.sections).toEqual(before.sections);
    expect(state.spec.value.solutions).toEqual(before.solutions);
    await flip();
    expect(state.spec.value).toEqual({ ...before, title: 'Another title' });
    expect(errors()).toEqual([]);
  });

  it('shows the size the book holds while it doesn’t fit, and a step down fixes it', async () => {
    await open({ trim: '6x9', solutions: { include: true, perPage: 4 }, sections: [maze('s1', 116, 12, 14)] });
    await flip();
    const across = byId('builder-s1-cols')!;
    expect(errors()).not.toEqual([]);
    expect([across.value, across.max]).toEqual(['12', '12']);
    fireEvent.input(across, { target: { value: '11' } });
    await settle();
    expect(state.spec.value.sections[0]).toMatchObject({ size: { cols: 11, rows: 14 } });
    expect(errors()).toEqual([]);
    expect(byId('builder-s1-cols')!.max).toBe('11');
    await flip();
  });

  it('does the same for a word search grid', async () => {
    await open({ largePrint: true, solutions: { include: true, perPage: 1 }, sections: [words(36, 20), { ...words(36, 20), id: 's2' }] });
    await flip();
    const grid = byId('builder-s1-grid-size')!;
    expect(errors()).not.toEqual([]);
    expect([grid.value, grid.max]).toEqual(['20', '20']);
    await flip();
  });
});
