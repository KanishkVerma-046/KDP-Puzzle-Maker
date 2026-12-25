// @vitest-environment happy-dom
import { act, render } from '@testing-library/preact';
import { describe, expect, it, vi } from 'vitest';
import WordSearchActions from '@components/tools/wordsearch/WordSearchActions';
import WordSearchPreview from '@components/tools/wordsearch/WordSearchPreview';
import WordSearchSettings from '@components/tools/wordsearch/WordSearchSettings';
import { print } from '@components/tools/wordsearch/state';
import { generateWordSearch } from '@lib/puzzles';
import { WORD_SEARCH_DEFAULTS } from '@lib/tools/wordsearch';

const words = ['Elephant', 'Giraffe', 'Zebra', 'Lion', 'Tiger', 'Monkey'];
const sample = generateWordSearch({ words, size: WORD_SEARCH_DEFAULTS.size, directions: WORD_SEARCH_DEFAULTS.directions, filler: WORD_SEARCH_DEFAULTS.filler, seed: 4 });
const themeList = [{ id: 'animals', title: 'Animals', count: 6, audience: 'all' as const }];
const wait = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));

describe('a preview island that hydrates after the maker has started', () => {
  it('holds Print until the print pages are there (F-064)', async () => {
    const printed: number[] = [];
    window.print = vi.fn(() => void printed.push(document.querySelectorAll('.print-pages svg').length));
    render(<WordSearchSettings themeList={themeList} defaultWords={words} />);
    render(<WordSearchActions defaultWords={words} />);
    // The fallback starts the maker without the preview.
    await wait(3200);
    const held = print();
    await wait(100);
    expect(window.print).not.toHaveBeenCalled();
    render(<WordSearchPreview sample={sample} defaultWords={words} />);
    await act(async () => void (await held));
    expect(printed).toEqual([2]);
  }, 20000);
});
