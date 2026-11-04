// @vitest-environment happy-dom
import { act, render } from '@testing-library/preact';
import { describe, expect, it, vi } from 'vitest';
import { SAMPLE_THEMES } from '@lib/tools/builder';
import { loadWordLists, wordListIndex } from '@lib/wordlists/catalog';
import BookBuilder from './BookBuilder';
import { LAYOUT_DELAY_MS, state } from './state';

const lists = loadWordLists();
const initialLists = Object.fromEntries(SAMPLE_THEMES.map((id) => [id, lists.find((l) => l.id === id)!]));

// A first visit (no draft) from /book-builder?preset=thanksgiving: the preset opens at once.
describe('a preset link without a draft', () => {
  vi.useFakeTimers();
  localStorage.clear();
  history.replaceState(null, '', '/book-builder?preset=thanksgiving');
  render(<BookBuilder themes={wordListIndex()} initialLists={initialLists} buildYear={2026} />);

  it('opens the preset without asking and says so', async () => {
    await act(async () => void vi.advanceTimersByTime(LAYOUT_DELAY_MS + 600));
    expect(state.spec.value.title).toBe('Thanksgiving Word Search');
    expect(state.pendingPreset.value).toBeNull();
    expect(state.status.value).toBe('Opened the Thanksgiving word search book. Change anything you like.');
    expect(location.search).toBe('');
  });
});
