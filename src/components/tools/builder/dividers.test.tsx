// @vitest-environment happy-dom
import { act, fireEvent, render } from '@testing-library/preact';
import { describe, expect, it, vi } from 'vitest';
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
});
