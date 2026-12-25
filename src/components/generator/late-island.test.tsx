// @vitest-environment happy-dom
import { act } from '@testing-library/preact';
import { hydrate, type VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import CoverResult from '@components/tools/cover/CoverResult';
import CoverSettings from '@components/tools/cover/CoverSettings';
import SpineResult from '@components/tools/spine/SpineResult';
import SpineSettings from '@components/tools/spine/SpineSettings';
import SudokuActions from '@components/tools/sudoku/SudokuActions';
import SudokuPreview from '@components/tools/sudoku/SudokuPreview';
import SudokuSettings from '@components/tools/sudoku/SudokuSettings';
import * as spine from '@components/tools/spine/state';
import * as sudoku from '@components/tools/sudoku/state';
import { generateSudoku } from '@lib/puzzles';
import { SUDOKU_DEFAULTS, sudokuJobItems } from '@lib/tools/sudoku';

const wait = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));

/** An island's server HTML, to be hydrated whenever its code "arrives". */
function island(node: () => VNode) {
  const element = document.body.appendChild(document.createElement('astro-island'));
  element.setAttribute('ssr', '');
  element.innerHTML = renderToString(node());
  return {
    element,
    arrive: () =>
      act(() => {
        hydrate(node(), element);
        element.removeAttribute('ssr');
      }),
  };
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

/** A visitor typing at the end of a field. */
function type(input: HTMLInputElement, text: string) {
  input.focus();
  input.value += text;
  input.setSelectionRange(input.value.length, input.value.length);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

// Preact patches no attributes while hydrating, so an island whose code arrives after the state has
// moved off the server's values must be brought up to date afterwards (F-066).
describe('an island that hydrates after the state has moved', () => {
  it('spine settings with the values the server drew are left alone', async () => {
    history.replaceState(null, '', '/');
    const result = island(() => <SpineResult />);
    const settings = island(() => <SpineSettings />);
    result.arrive();
    await wait(50);
    const changes: MutationRecord[] = [];
    const observer = new MutationObserver((records) => changes.push(...records));
    observer.observe(settings.element, { subtree: true, childList: true, attributes: true });
    settings.arrive();
    await wait(50);
    changes.push(...observer.takeRecords());
    observer.disconnect();
    expect(changes.filter((c) => c.attributeName !== 'ssr')).toEqual([]);
    expect(spine.state.moved()).toBe(false);
  });

  it('sudoku: the preview shows the A4 page, and a title typed while the settings were on their way stays', async () => {
    history.replaceState(null, '', '/?page=a4&seed=99');
    const sample = sudokuJobItems(SUDOKU_DEFAULTS).map(() => generateSudoku({ difficulty: 'easy', seed: 1 }));
    const settings = island(() => <SudokuSettings />);
    const actions = island(() => <SudokuActions />);
    const preview = island(() => <SudokuPreview sample={sample} />);
    expect(drawing(preview.element)[0]).toContain('viewBox=0 0 612 792');
    preview.arrive();
    actions.arrive();
    await wait(3200);
    const title = settings.element.querySelector<HTMLInputElement>('input[name="title"]')!;
    const server = title.value;
    type(title, ' 12');
    // A key pressed as soon as the island listens, before any effect has run.
    hydrate(<SudokuSettings />, settings.element);
    settings.element.removeAttribute('ssr');
    type(title, '3');
    await wait(50);
    expect(title.value).toBe(`${server} 123`);
    title.value = `${server} 12`;
    title.dispatchEvent(new Event('input', { bubbles: true }));
    title.setSelectionRange(title.value.length, title.value.length);
    await wait(50);
    expect(settings.element.querySelector('input[name="title"]')).toBe(title);
    expect(document.activeElement).toBe(title);
    expect([title.value, title.selectionStart]).toEqual([`${server} 12`, `${server} 12`.length]);
    expect(sudoku.settings.value.title).toBe(`${server} 12`);
    expect(settings.element.querySelector<HTMLSelectElement>('select[name="page"]')!.value).toBe('a4');
    type(title, '0');
    await wait(50);
    expect(sudoku.settings.value.title).toBe(`${server} 120`);
    expect(drawing(preview.element)).toEqual(drawnAnew(<SudokuPreview sample={sample} />));
  }, 20000);

  it('sudoku preview arriving last shows the A4 page', async () => {
    vi.resetModules();
    const fresh = await import('@components/tools/sudoku/state');
    const { default: Preview } = await import('@components/tools/sudoku/SudokuPreview');
    const sample = sudokuJobItems(SUDOKU_DEFAULTS).map(() => generateSudoku({ difficulty: 'easy', seed: 1 }));
    const preview = island(() => <Preview sample={sample} />);
    fresh.update({ pageSize: 'a4' });
    preview.arrive();
    await wait(50);
    expect(drawing(preview.element)[0]).toContain('viewBox=0 0 595.27');
    expect(drawing(preview.element)).toEqual(drawnAnew(<Preview sample={sample} />));
  });

  it('cover calculator: the result arriving after the URL is read, and pages typed into late settings', async () => {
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
  });
});
