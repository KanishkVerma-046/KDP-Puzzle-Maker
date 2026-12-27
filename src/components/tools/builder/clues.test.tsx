// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultBookSpec, defaultSection, type WordSearchSectionSpec } from '@lib/book/spec';
import { SectionCard } from './SectionCard';
import { state } from './state';

const section = () => state.spec.value.sections[0] as WordSearchSectionSpec;

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('clue mode in a section card', () => {
  const card = () => <SectionCard section={section()} index={0} count={1} limits={undefined} />;

  it('switches on with a line for each word, and off again keeping what was typed', async () => {
    vi.useFakeTimers();
    state.spec.value = { ...defaultBookSpec(), sections: [{ ...defaultSection('wordsearch', 's1'), words: { source: 'custom', list: ['Tiger', 'Lion'] } }] };
    const view = render(card());
    const box = () => screen.getByRole('checkbox', { name: /Print clues/ }) as HTMLInputElement;
    await act(() => void fireEvent.click(box()));
    expect(section().clues).toEqual(['Tiger:', 'Lion:']);
    view.rerender(card());
    await act(() => void fireEvent.input(screen.getByRole('textbox', { name: 'Clues' }), { target: { value: 'Tiger: Stripes\nLion:' } }));
    view.rerender(card());
    await act(() => void fireEvent.click(box()));
    expect('clues' in section()).toBe(false);
    view.rerender(card());
    await act(() => void fireEvent.click(box()));
    expect(section().clues).toEqual(['Tiger: Stripes', 'Lion:']);
  });

  it('is off limits for theme lists, and says why', () => {
    state.spec.value = defaultBookSpec();
    render(card());
    expect((screen.getByRole('checkbox', { name: /Print clues/ }) as HTMLInputElement).disabled).toBe(true);
    expect(document.body.textContent).toContain('the ready theme lists have no clues');
  });
});
