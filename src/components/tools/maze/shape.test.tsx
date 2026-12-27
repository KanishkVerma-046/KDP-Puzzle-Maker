// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import { MAZE_DEFAULTS } from '@lib/tools/maze';
import MazeSettings from './MazeSettings';
import { ready, setPerPage, settings, shapeError, start } from './state';

afterEach(cleanup);

describe('maze shape in the maker', () => {
  it('is a rectangle by default, and says what a shape needs without changing the size', async () => {
    settings.value = MAZE_DEFAULTS;
    render(<MazeSettings />);
    const select = screen.getByRole('combobox', { name: 'Maze shape' }) as HTMLSelectElement;
    expect([...select.options].map((o) => o.textContent)).toEqual(['Rectangle', 'Heart', 'Circle', 'Star', 'Diamond', 'Tree', 'Cross']);
    expect('shape' in settings.value).toBe(false);
    await act(() => void fireEvent.change(select, { target: { value: 'star' } }));
    expect(settings.value).toMatchObject({ shape: 'star', cols: MAZE_DEFAULTS.cols, rows: MAZE_DEFAULTS.rows });
    expect(shapeError.value).toContain('at least 13 × 13');
    expect(ready.value).toBe(false);
    expect(document.body.textContent).toContain('at least 13 × 13 squares');
    await act(() => void fireEvent.change(select, { target: { value: '' } }));
    expect('shape' in settings.value).toBe(false);
    expect(ready.value).toBe(true);
  });

  it('keeps the sliders on the size in use when the page can’t hold the shape', async () => {
    history.replaceState(null, '', '/maze-generator?size=12x14&shape=heart');
    render(<MazeSettings />);
    await act(() => {
      start('settings');
      start('actions');
      start('preview');
    });
    await act(() => setPerPage(2));
    expect(shapeError.value).toContain('at most');
    for (const [name, value] of [['cols', settings.value.cols], ['rows', settings.value.rows]] as const) {
      const slider = document.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
      expect(slider.value).toBe(String(value));
      expect(Number(slider.max)).toBeGreaterThanOrEqual(value);
    }
  });
});
