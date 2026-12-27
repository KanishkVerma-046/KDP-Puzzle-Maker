// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import { defaultBookSpec, type WordSearchSectionSpec } from '@lib/book/spec';
import { SectionCard } from './SectionCard';
import { state } from './state';

const section = () => state.spec.value.sections[0] as WordSearchSectionSpec;

afterEach(cleanup);

describe('grid shape in a section card', () => {
  it('is a square by default, takes a named shape and drops the field again for a square', async () => {
    state.spec.value = defaultBookSpec();
    const card = () => <SectionCard section={section()} index={0} count={1} limits={undefined} />;
    const view = render(card());
    const select = () => screen.getByRole('combobox', { name: 'Grid shape' }) as HTMLSelectElement;
    expect('shape' in section()).toBe(false);
    expect([...select().options].map((o) => o.textContent)).toEqual(['Square', 'Heart', 'Circle', 'Star', 'Diamond', 'Tree', 'Cross']);
    await act(() => void fireEvent.change(select(), { target: { value: 'heart' } }));
    expect(section().shape).toBe('heart');
    expect(section().gridSize).toBe(15);
    view.rerender(card());
    expect(document.body.textContent).toContain('holds fewer words than a square');
    await act(() => void fireEvent.change(select(), { target: { value: '' } }));
    expect('shape' in section()).toBe(false);
  });
});
