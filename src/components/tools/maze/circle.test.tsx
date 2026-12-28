// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import MazeSettings from './MazeSettings';
import { ready, settings, start } from './state';

afterEach(cleanup);

describe('circular mazes in the maker', () => {
  it('swap the two size sliders for rings, and give the squares’ size back', async () => {
    history.replaceState(null, '', '/maze-generator?page=letter&size=8x10&aud=kids');
    render(<MazeSettings />);
    await act(() => {
      start('settings');
      start('actions');
      start('preview');
    });
    const before = settings.value;
    const select = screen.getByRole('combobox', { name: 'Cell shape' });
    await act(() => void fireEvent.change(select, { target: { value: 'circle' } }));
    expect(settings.value).toEqual({ ...before, cellStyle: 'circle', rings: 5 });
    expect(ready.value).toBe(true);
    expect(document.querySelector<HTMLInputElement>('input[name="rings"]')!.value).toBe('5');
    expect(document.querySelector('input[name="cols"]')).toBeNull();
    expect(document.body.textContent).toContain('Top and bottom');
    await act(() => void fireEvent.change(select, { target: { value: '' } }));
    expect(settings.value).toEqual(before);
    // The rings chosen come back with the circle.
    await act(() => void fireEvent.change(select, { target: { value: 'circle' } }));
    await act(() => void fireEvent.input(document.querySelector('input[name="rings"]')!, { target: { value: '7' } }));
    await act(() => void fireEvent.change(select, { target: { value: '' } }));
    await act(() => void fireEvent.change(select, { target: { value: 'circle' } }));
    expect(settings.value.rings).toBe(7);
  });
});
