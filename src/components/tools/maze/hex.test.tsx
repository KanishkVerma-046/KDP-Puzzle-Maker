// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import MazeSettings from './MazeSettings';
import { cellError, ready, settings, start } from './state';

afterEach(cleanup);

describe('hexagon cells in the maker', () => {
  it('are refused where they don’t fit, keeping the size and mazes per page as chosen', async () => {
    history.replaceState(null, '', '/maze-generator?page=letter&per=4&size=8x10&aud=kids');
    render(<MazeSettings />);
    await act(() => {
      start('settings');
      start('actions');
      start('preview');
    });
    const select = screen.getByRole('combobox', { name: 'Cell shape' }) as HTMLSelectElement;
    expect([...select.options].map((o) => o.textContent)).toEqual(['Square', 'Hexagon', 'Circular (rings)']);
    const before = settings.value;
    await act(() => void fireEvent.change(select, { target: { value: 'hex' } }));
    expect(settings.value).toEqual({ ...before, cellStyle: 'hex' });
    expect(cellError.value).toContain('hexagon');
    expect(document.body.textContent).toContain(cellError.value!);
    expect(ready.value).toBe(false);
    expect(document.querySelector<HTMLInputElement>('input[name="cols"]')!.value).toBe(String(before.cols));
    await act(() => void fireEvent.change(select, { target: { value: '' } }));
    expect(settings.value).toEqual(before);
    expect(ready.value).toBe(true);
  });
});
