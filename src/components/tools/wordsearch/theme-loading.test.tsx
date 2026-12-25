// @vitest-environment happy-dom
import { act, render } from '@testing-library/preact';
import { describe, expect, it, vi } from 'vitest';
import { downloadPrintable } from '@components/generator/pdf-download';
import { generateWordSearch } from '@lib/puzzles';
import { WORD_SEARCH_DEFAULTS } from '@lib/tools/wordsearch';
import { loadWordList, loadWordListWords } from '@lib/wordlists/load';
import WordSearchActions from './WordSearchActions';
import WordSearchPreview from './WordSearchPreview';
import WordSearchSettings from './WordSearchSettings';
import { applyTheme, chooseTheme, download, loadingTheme, print, settings, update } from './state';

vi.mock('@components/generator/pdf-download', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@components/generator/pdf-download')>()),
  downloadPrintable: vi.fn(async () => {}),
  prefetchPdf: vi.fn(),
}));
vi.mock('@lib/wordlists/load', async (importOriginal) => {
  const real = await importOriginal<typeof import('@lib/wordlists/load')>();
  return { ...real, loadWordList: vi.fn(real.loadWordList), loadWordListWords: vi.fn(real.loadWordListWords) };
});

const words = ['Elephant', 'Giraffe', 'Zebra', 'Lion', 'Tiger', 'Monkey'];
const sample = generateWordSearch({ words, size: WORD_SEARCH_DEFAULTS.size, directions: WORD_SEARCH_DEFAULTS.directions, filler: WORD_SEARCH_DEFAULTS.filler, seed: 4 });
const themeList = [
  { id: 'animals', title: 'Animals', count: 6, audience: 'all' as const },
  { id: 'ocean', title: 'Ocean', count: 3, audience: 'all' as const },
];

const button = (name: string) => [...document.querySelectorAll('button')].find((b) => b.textContent!.trim().startsWith(name)) as HTMLButtonElement;
const enabled = () => [button('Download PDF'), button('Print')].map((b) => !b.disabled);
const status = () => [...document.querySelectorAll('[role=status]')].map((e) => e.textContent).join(' ');
const made = vi.mocked(downloadPrintable);
const tick = (ms = 0) => act(() => new Promise<void>((r) => setTimeout(r, ms)));

describe('a theme link whose list is slow to arrive', () => {
  it('offers nothing until the words asked for are on screen, and says it is loading (F-064)', async () => {
    let arrive!: (list: { title: string; words: string[] }) => void;
    vi.mocked(loadWordList).mockReturnValueOnce(new Promise((resolve) => (arrive = resolve)));
    history.replaceState(null, '', '/word-search-maker?theme=ocean');
    window.print = vi.fn();
    render(<WordSearchActions defaultWords={words} />);
    render(<WordSearchPreview sample={sample} defaultWords={words} />);
    // The settings island isn't up yet, so the URL is unread: a click waits, and takes nothing.
    const early = download();
    const earlyPrint = print();
    await tick();
    expect(made).not.toHaveBeenCalled();
    render(<WordSearchSettings themeList={themeList} defaultWords={words} />);
    await tick(20);
    expect(made).not.toHaveBeenCalled();
    expect(window.print).not.toHaveBeenCalled();
    expect(enabled()).toEqual([false, false]);
    expect(status()).toContain('Loading the Ocean list');
    expect(document.querySelector('.print-pages svg')).toBeNull();

    await act(async () => arrive({ title: 'Ocean', words: ['Whale', 'Shark', 'Coral'] }));
    // Both early clicks are honoured, with no second click.
    await act(async () => void (await Promise.all([early, earlyPrint])));
    expect(made).toHaveBeenCalledTimes(1);
    expect(window.print).toHaveBeenCalledTimes(1);
    const { result } = made.mock.lastCall![0] as { result: { placements: { display: string }[] } };
    expect(result.placements.map((p) => p.display).sort()).toEqual(['Coral', 'Shark', 'Whale']);
    expect(enabled()).toEqual([true, true]);
    expect(status()).not.toContain('Loading the');
  });

  it('clicks held for a list that then fails do nothing', async () => {
    made.mockClear();
    vi.mocked(window.print).mockClear();
    let fail!: (error: Error) => void;
    vi.mocked(loadWordListWords).mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    await act(async () => chooseTheme('ocean'));
    const held = [download(), print()];
    await tick();
    await act(async () => fail(new Error('offline')));
    await act(async () => void (await Promise.all(held)));
    expect(made).not.toHaveBeenCalled();
    expect(window.print).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('The Ocean list didn’t load');
  });

  it('a second choice that fails leaves no theme claiming words that never arrived', async () => {
    vi.mocked(loadWordList).mockReturnValueOnce(new Promise(() => {}));
    let fail!: (error: Error) => void;
    vi.mocked(loadWordListWords).mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    settings.value = { ...settings.value, theme: 'ocean' };
    loadingTheme.value = 'ocean';
    await act(async () => chooseTheme('animals'));
    await act(async () => fail(new Error('offline')));
    expect(settings.value.theme).toBe(WORD_SEARCH_DEFAULTS.theme);

    // The visitor's own words stay their own when a choice fails.
    vi.mocked(loadWordListWords).mockRejectedValueOnce(new Error('offline'));
    await act(async () => update({ theme: null }));
    await act(() => applyTheme(themeList[0]!));
    expect(settings.value.theme).toBeNull();
  });
});
