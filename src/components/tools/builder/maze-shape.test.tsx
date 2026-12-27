// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import { defaultBookSpec, defaultSection, type MazeSectionSpec } from '@lib/book/spec';
import { SectionCard } from './SectionCard';
import { state } from './state';

const section = () => state.spec.value.sections[0] as MazeSectionSpec;

afterEach(cleanup);

describe('maze shape in a section card', () => {
  it('is a rectangle by default, takes a named shape and drops the field again', async () => {
    state.spec.value = { ...defaultBookSpec(), sections: [defaultSection('maze')] };
    const card = () => <SectionCard section={section()} index={0} count={1} limits={undefined} />;
    const view = render(card());
    const select = () => screen.getByRole('combobox', { name: 'Maze shape' }) as HTMLSelectElement;
    const { size } = section();
    expect('shape' in section()).toBe(false);
    expect([...select().options].map((o) => o.textContent)).toEqual(['Rectangle', 'Heart', 'Circle', 'Star', 'Diamond', 'Tree', 'Cross']);
    await act(() => void fireEvent.change(select(), { target: { value: 'tree' } }));
    expect(section()).toMatchObject({ shape: 'tree', size });
    view.rerender(card());
    expect(document.body.textContent).toContain('one and a half times');
    await act(() => void fireEvent.change(select(), { target: { value: '' } }));
    expect('shape' in section()).toBe(false);
  });
});
