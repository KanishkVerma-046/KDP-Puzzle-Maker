// @vitest-environment happy-dom
import { act } from '@testing-library/preact';
import { hydrate, type VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import CoverResult from '@components/tools/cover/CoverResult';
import CoverSettings from '@components/tools/cover/CoverSettings';
import SudokuActions from '@components/tools/sudoku/SudokuActions';
import SudokuPreview from '@components/tools/sudoku/SudokuPreview';
import SudokuSettings from '@components/tools/sudoku/SudokuSettings';
import { generateSudoku } from '@lib/puzzles';
import { SUDOKU_DEFAULTS, sudokuJobItems } from '@lib/tools/sudoku';

const wait = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));

/** An island's server HTML, to be hydrated whenever its code "arrives". */
function island(node: () => VNode) {
  const element = document.body.appendChild(document.createElement('div'));
  element.innerHTML = renderToString(node());
  return { element, arrive: () => act(() => hydrate(node(), element)) };
}

/** Every attribute of the page or diagram an island draws. */
const drawing = (box: Element) =>
  [...box.querySelectorAll('svg[role="img"], svg[role="img"] *')].map((e) => [...e.attributes].map((a) => `${a.name}=${a.value}`).sort().join(' '));
/** The same, drawn from nothing with the state as it is now. */
const drawnAnew = (node: VNode) => {
  const box = document.createElement('div');
  box.innerHTML = renderToString(node);
  return drawing(box);
};

// Preact doesn't patch attributes while hydrating, so an island whose code arrives after the state has
// moved off the server's values must be drawn anew (F-066).
describe('an island that hydrates after the state has moved', () => {
  it('sudoku preview after the start fallback: the A4 page, not A4 digits on the Letter one', async () => {
    history.replaceState(null, '', '/?page=a4&seed=99');
    const sample = sudokuJobItems(SUDOKU_DEFAULTS).map(() => generateSudoku({ difficulty: 'easy', seed: 1 }));
    const settings = island(() => <SudokuSettings />);
    const actions = island(() => <SudokuActions />);
    const preview = island(() => <SudokuPreview sample={sample} />);
    expect(drawing(preview.element)[0]).toContain('viewBox=0 0 612 792');
    settings.arrive();
    actions.arrive();
    await wait(3200);
    preview.arrive();
    await wait(50);
    expect(drawing(preview.element)[0]).toContain('viewBox=0 0 595.27');
    expect(drawing(preview.element)).toEqual(drawnAnew(<SudokuPreview sample={sample} />));
  }, 20000);

  it('cover calculator result after the settings have read the URL', async () => {
    history.replaceState(null, '', '/?trim=6x9&pages=300');
    const settings = island(() => <CoverSettings />);
    const result = island(() => <CoverResult />);
    const server = result.element.innerHTML;
    settings.arrive();
    await wait(50);
    result.arrive();
    await wait(50);
    expect(result.element.innerHTML).not.toBe(server);
    expect(drawing(result.element)).toEqual(drawnAnew(<CoverResult />));
  }, 20000);
});
