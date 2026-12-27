// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { STORAGE_KEYS } from '@config/storage';

/** A fresh visit: new module state, the same storage. */
async function visit(search = '') {
  vi.resetModules();
  const state = await import('./state');
  history.replaceState(null, '', `/word-search-maker${search}`);
  state.start('settings');
  state.start('actions');
  state.start('preview');
  return state;
}
const stored = () => JSON.parse(localStorage.getItem(STORAGE_KEYS.wordSearchDraft)!) as { words: string; message?: string };

describe('the hidden message in the draft', () => {
  it('stays changed or cleared after a reload, without the words being touched', async () => {
    let state = await visit();
    state.setWordsText('apple\nbanana\ncherry\ngrape');
    state.setMessage('OLD MESSAGE');
    expect(stored().message).toBe('OLD MESSAGE');

    state = await visit();
    expect(state.settings.value.message).toBe('OLD MESSAGE');
    state.setMessage('NEW ONE');
    expect(stored().message).toBe('NEW ONE');

    state = await visit();
    state.setMessage('');
    expect('message' in stored()).toBe(false);
    state = await visit();
    expect(state.settings.value.message).toBe('');
  });

  it('is cleared from the kept words when cleared while a theme is chosen', async () => {
    localStorage.setItem(STORAGE_KEYS.wordSearchDraft, JSON.stringify({ words: 'apple\nbanana', title: '', message: 'OLD MESSAGE' }));
    const state = await visit();
    state.update({ theme: 'animals' });
    state.setMessage('');
    expect(stored()).toEqual({ words: 'apple\nbanana', title: '' });
  });

  it('is left alone by a visit to a theme link', async () => {
    const saved = { words: 'apple\nbanana', title: '', message: 'KEEP ME' };
    localStorage.setItem(STORAGE_KEYS.wordSearchDraft, JSON.stringify(saved));
    const state = await visit('?theme=christmas');
    state.update({ size: 14 });
    expect(stored()).toEqual(saved);
    state.setMessage('Another');
    state.setMessage('');
    expect(stored()).toEqual(saved);
    expect((await visit()).settings.value.message).toBe('KEEP ME');
  });
});
