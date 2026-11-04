// @vitest-environment happy-dom
import { act, fireEvent, render, screen } from '@testing-library/preact';
import { describe, expect, it, vi } from 'vitest';
import { STORAGE_KEYS } from '@config/storage';
import { serializeSpec } from '@lib/book/spec';
import { sampleBook, SAMPLE_THEMES } from '@lib/tools/builder';
import { loadWordLists, wordListIndex } from '@lib/wordlists/catalog';
import BookBuilder from './BookBuilder';
import { LAYOUT_DELAY_MS, state } from './state';

const lists = loadWordLists();
const initialLists = Object.fromEntries(SAMPLE_THEMES.map((id) => [id, lists.find((l) => l.id === id)!]));

// A visitor with a draft of their own follows /book-builder?preset=christmas (one visit, in order).
describe('a preset link over a draft', () => {
  vi.useFakeTimers();
  const draft = { ...sampleBook(), title: 'My Own Book' };
  localStorage.setItem(STORAGE_KEYS.bookDraft, serializeSpec(draft));
  history.replaceState(null, '', '/book-builder?preset=christmas#top');
  render(<BookBuilder themes={wordListIndex()} initialLists={initialLists} buildYear={2026} />);
  const settle = () => act(async () => void vi.advanceTimersByTime(LAYOUT_DELAY_MS + 600));

  it('keeps the draft and asks before replacing it, once', async () => {
    await settle();
    expect(state.spec.value.title).toBe('My Own Book');
    expect(document.body.textContent).toContain('Replace your book with the Christmas word search book?');
    // The link's preset parameter is gone, so a reload doesn't ask again; the rest of the URL stays.
    expect(location.search).toBe('');
    expect(location.hash).toBe('#top');
  });

  it('opens the preset on “Open”, and saves it as the draft', async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Open the Christmas word search book' }));
    await settle();
    expect(state.spec.value.title).toBe('Christmas Word Search');
    expect(state.spec.value.sections[0]).toMatchObject({ type: 'wordsearch', count: 60, words: { source: 'themes', themes: ['christmas', 'winter-holidays'] } });
    expect(document.body.textContent).not.toContain('Replace your book with');
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.bookDraft)!).title).toBe('Christmas Word Search');
    expect(document.activeElement?.id).toBe('builder-book');
  });
});
