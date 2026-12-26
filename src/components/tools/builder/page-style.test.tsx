// @vitest-environment happy-dom
import { act, fireEvent, render } from '@testing-library/preact';
import { describe, expect, it, vi } from 'vitest';
import { serializeSpec } from '@lib/book/spec';
import { SAMPLE_THEMES, sampleBook } from '@lib/tools/builder';
import { loadWordLists, wordListIndex } from '@lib/wordlists/catalog';
import BookBuilder from './BookBuilder';
import { LAYOUT_DELAY_MS, state } from './state';

const lists = loadWordLists();
const initialLists = Object.fromEntries(SAMPLE_THEMES.map((id) => [id, lists.find((l) => l.id === id)!]));

// The island keeps module state, so this file walks through one visit in order.
describe('page style (R13)', () => {
  vi.useFakeTimers();
  render(<BookBuilder themes={wordListIndex()} initialLists={initialLists} buildYear={2026} />);
  const settle = () => act(async () => void vi.advanceTimersByTime(LAYOUT_DELAY_MS + 10));
  const radio = (value: string) => document.getElementById(`builder-page-style-${value}`) as HTMLInputElement;

  it('offers five visible choices in a named group, None chosen', () => {
    const radios = [...document.querySelectorAll<HTMLInputElement>('input[name="builder-page-style"]')];
    expect(radios.map((r) => r.value)).toEqual(['none', 'line', 'double', 'corners', 'rounded']);
    expect(radios[0]!.closest('fieldset')!.querySelector('legend')!.textContent).toBe('Page style');
    expect(radio('none').checked).toBe(true);
  });

  it('changes nothing but the style, and None gives back the same book', async () => {
    const before = serializeSpec(state.spec.value);
    const pages = state.layout.value!.pageCount;
    fireEvent.click(radio('double'));
    await settle();
    expect(state.spec.value.pageStyle).toBe('double');
    expect(state.layout.value!.pageCount).toBe(pages);
    expect({ ...state.spec.value, pageStyle: undefined }).toEqual({ ...sampleBook(), pageStyle: undefined });
    fireEvent.click(radio('none'));
    await settle();
    expect('pageStyle' in state.spec.value).toBe(false);
    expect(serializeSpec(state.spec.value)).toBe(before);
  });

  it('says why a book with minimum margins can’t have one, and None recovers', async () => {
    await act(() => void state.update({ margins: 'minimum' }));
    fireEvent.click(radio('line'));
    await settle();
    expect(radio('line').getAttribute('aria-invalid')).toBe('true');
    expect(document.body.textContent).toContain('leave no room for a page border');
    fireEvent.click(radio('none'));
    await settle();
    expect(radio('none').getAttribute('aria-invalid')).toBeNull();
  });
});
