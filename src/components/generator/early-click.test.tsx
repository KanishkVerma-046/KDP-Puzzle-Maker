// @vitest-environment happy-dom
import { render } from '@testing-library/preact';
import { describe, expect, it, vi } from 'vitest';
import PrintPages from '@components/generator/PrintPages';
import * as maze from '@components/tools/maze/state';
import * as sudoku from '@components/tools/sudoku/state';
import * as wordsearch from '@components/tools/wordsearch/state';

// A Print click made before the islands have started is held, not dropped: the URL is read in between,
// which replaces the settings object the click saw (F-064).
describe.each([
  ['word search', wordsearch],
  ['sudoku', sudoku],
  ['maze', maze],
])('%s: Print clicked before start', (_, maker) => {
  it('prints once what the URL asks for is made', async () => {
    window.print = vi.fn();
    history.replaceState(null, '', '/?seed=99&page=letter');
    if (maker === wordsearch) wordsearch.init({ defaultWords: ['Robin', 'Sparrow', 'Finch'] });
    // The print pages a preview island would bring.
    render(
      <PrintPages width={612} height={792}>
        <p />
      </PrintPages>,
    );
    const held = maker.print();
    expect(window.print).not.toHaveBeenCalled();
    maker.start('settings');
    maker.start('actions');
    maker.start('preview');
    await held;
    expect(maker.settings.value.seed).toBe(99);
    expect(window.print).toHaveBeenCalledTimes(1);
  }, 20000);
});
