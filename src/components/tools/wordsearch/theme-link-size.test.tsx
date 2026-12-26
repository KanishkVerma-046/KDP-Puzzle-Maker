// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WORD_SEARCH_DEFAULTS } from '@lib/tools/wordsearch';

/** The maker as a fresh page opened at `url`. */
async function open(url: string) {
  vi.resetModules();
  localStorage.clear();
  history.replaceState(null, '', url);
  const state = await import('./state');
  const { loadWordListWords } = await import('@lib/wordlists/load');
  // As on the page: the default theme's words are on screen while the linked list loads.
  state.init({ defaultWords: await loadWordListWords(WORD_SEARCH_DEFAULTS.theme!) });
  state.start('settings');
  state.start('actions');
  state.start('preview');
  await vi.waitFor(() => expect(state.wordsText.value).toContain('Flamingo'));
  return state;
}

describe('a theme link with a grid size', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('keeps a size the theme’s own list allows', async () => {
    const { settings, limit } = await open('/word-search-maker?theme=birds&page=8.25x6&size=20&seed=1');
    expect(limit.value).toBeGreaterThanOrEqual(20);
    expect(settings.value.size).toBe(20);
  });

  it('still lowers a size the page cannot hold, once the list is in', async () => {
    const { settings, limit } = await open('/word-search-maker?theme=birds&page=8.25x6&size=25&seed=1');
    expect(limit.value).toBeLessThan(25);
    expect(settings.value.size).toBe(limit.value);
  });
});
