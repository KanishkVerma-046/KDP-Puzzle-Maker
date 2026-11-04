// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { settings, start, wordsText } from './state';

// The printable pages link to /word-search-maker?theme=christmas: the maker opens with that
// list's words and its title, as if the theme had been picked.
describe('a theme link', () => {
  it('loads the theme’s words and title', async () => {
    history.replaceState(null, '', '/word-search-maker?theme=christmas');
    start('settings');
    start('actions');
    start('preview');
    expect(settings.value.theme).toBe('christmas');
    await vi.waitFor(() => expect(settings.value.title).toBe('Christmas'));
    expect(wordsText.value.split('\n')).toContain('Mistletoe');
  });
});
