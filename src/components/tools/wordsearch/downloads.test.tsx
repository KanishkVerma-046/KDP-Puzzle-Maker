// @vitest-environment happy-dom
import { act, fireEvent, render } from '@testing-library/preact';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { downloadPrintable } from '@components/generator/pdf-download';
import { generateWordSearch } from '@lib/puzzles';
import { WORD_SEARCH_DEFAULTS } from '@lib/tools/wordsearch';
import { loadWordList, loadWordListWords } from '@lib/wordlists/load';
import WordSearchActions from './WordSearchActions';
import WordSearchPreview from './WordSearchPreview';
import WordSearchSettings from './WordSearchSettings';
import { applyTheme, chooseTheme, download, print, runner, setWordsText, settings, update, wordsText } from './state';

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
  { id: 'animals', title: 'Animals', count: 6 },
  { id: 'christmas', title: 'Christmas', count: 44 },
  { id: 'birds', title: 'Birds', count: 30 },
].map((t) => ({ ...t, audience: 'all' as const }));

const button = (name: string) => [...document.querySelectorAll('button')].find((b) => b.textContent!.trim().startsWith(name)) as HTMLButtonElement;
const enabled = () => [button('Download PDF'), button('Print')].map((b) => !b.disabled);
const printed = () => document.querySelectorAll('.print-pages svg').length;
const made = vi.mocked(downloadPrintable);
const tick = (ms = 0) => act(() => new Promise<void>((r) => setTimeout(r, ms)));
const settled = () => vi.waitFor(() => expect(runner.busy.value).toBe(false));
const lastWords = () => (made.mock.lastCall![0] as { result: { placements: { display: string }[] } }).result.placements.map((p) => p.display);

beforeAll(async () => {
  // A link to a theme whose list cannot be fetched.
  vi.mocked(loadWordList).mockRejectedValueOnce(new Error('offline'));
  history.replaceState(null, '', '/word-search-maker?theme=birds');
  window.print = vi.fn();
  render(
    <>
      <WordSearchSettings themeList={themeList} defaultWords={words} />
      <WordSearchActions defaultWords={words} />
      <WordSearchPreview sample={sample} defaultWords={words} />
    </>,
  );
  await tick(20);
});

describe('word search downloads', () => {
  it('a theme link whose list fails to load shows an error and blocks download and print', async () => {
    expect(document.body.textContent).toContain('The Birds list didn’t load');
    expect(enabled()).toEqual([false, false]);
    expect(printed()).toBe(0);
    await download();
    await print();
    expect(made).not.toHaveBeenCalled();
    expect(window.print).not.toHaveBeenCalled();
    await act(async () => void fireEvent.click(button('Keep these words')));
    expect(enabled()).toEqual([true, true]);
    expect(printed()).toBe(2);
  });

  it('during the debounce prints nothing stale, and a download waits for the words shown', async () => {
    await act(async () => setWordsText('Robin\nSparrow\nFinch'));
    expect(printed()).toBe(0);
    expect(enabled()).toEqual([true, true]);
    await act(() => download());
    expect(lastWords().sort()).toEqual(['Finch', 'Robin', 'Sparrow']);
    expect(printed()).toBe(2);
  });

  it('after a failed run blocks download and print, says why, and recovers', async () => {
    made.mockClear();
    // The whole Christmas list typed as the visitor's own words can't be placed.
    const list = (await vi.mocked(loadWordListWords)('christmas')).join('\n');
    await act(async () => setWordsText(list));
    await vi.waitFor(() => expect(runner.failure.value).toBeTruthy());
    await tick();
    expect(enabled()).toEqual([false, false]);
    expect(printed()).toBe(0);
    expect(document.querySelector('.print-pages')!.textContent).toContain('Nothing to print');
    await download();
    expect(made).not.toHaveBeenCalled();
    await act(async () => setWordsText('Robin\nSparrow\nFinch'));
    await act(() => download());
    expect(made).toHaveBeenCalledTimes(1);
    expect(enabled()).toEqual([true, true]);
  });

  it('a theme with more words than fit is made from some of them, and says so (F-020)', async () => {
    made.mockClear();
    // The visitor typed words above, so the menu asks first.
    await act(async () => chooseTheme('christmas'));
    await act(() => applyTheme(themeList[1]!));
    await act(() => vi.waitFor(() => expect(runner.result.value?.placements).toHaveLength(24), { timeout: 5000 }));
    await tick();
    expect(runner.failure.value).toBeFalsy();
    expect(enabled()).toEqual([true, true]);
    expect(document.body.textContent).toContain('This puzzle uses 24 of the theme’s 44 words, chosen by the seed.');
    await act(() => download());
    const used = lastWords();
    expect(used).toHaveLength(24);
    const all = await vi.mocked(loadWordListWords)('christmas');
    expect(all).toEqual(expect.arrayContaining(used));
    await act(async () => setWordsText('Robin\nSparrow\nFinch'));
    await act(() => settled());
  });

  it('a download clicked while a run that then fails is under way makes nothing', async () => {
    made.mockClear();
    const many = (await vi.mocked(loadWordListWords)('christmas')).join('\n');
    await act(async () => setWordsText(many));
    await act(() => download());
    expect(made).not.toHaveBeenCalled();
    await act(async () => setWordsText('Robin\nSparrow\nFinch'));
    await act(() => settled());
  });

  it('blocks while a theme list is loading from the menu, and when it fails', async () => {
    made.mockClear();
    await act(async () => update({ theme: 'animals' }));
    await tick(350);
    let fail!: (error: Error) => void;
    vi.mocked(loadWordListWords).mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    await act(async () => chooseTheme('christmas'));
    expect(printed()).toBe(0);
    const waiting = download();
    await tick();
    expect(made).not.toHaveBeenCalled();
    await act(async () => fail(new Error('offline')));
    await act(() => waiting);
    expect(made).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('The Christmas list didn’t load');
    expect(settings.value.theme).toBe('animals');
    expect(enabled()).toEqual([false, false]);
    await act(async () => setWordsText(wordsText.value + '\nWren'));
    expect(document.body.textContent).not.toContain('list didn’t load');
    await act(() => download());
    expect(made).toHaveBeenCalledTimes(1);
  });

  it('blocks while the seed field shows something that is not a seed', async () => {
    made.mockClear();
    await tick(400);
    const seed = document.getElementById('wordsearch-seed') as HTMLInputElement;
    await act(async () => void fireEvent.input(seed, { target: { value: '12a' } }));
    expect(enabled()).toEqual([false, false]);
    expect(printed()).toBe(0);
    await download();
    expect(made).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Fix the seed to download or print');
    await act(async () => void fireEvent.input(seed, { target: { value: '12' } }));
    await act(() => download());
    expect(made).toHaveBeenCalledTimes(1);
  });
});
