// @vitest-environment happy-dom
import { act, render } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { SAMPLE_THEMES } from '@lib/tools/builder';
import { loadWordLists, wordListIndex } from '@lib/wordlists/catalog';
import BookBuilder from './BookBuilder';

const lists = loadWordLists();
const initialLists = Object.fromEntries(SAMPLE_THEMES.map((id) => [id, lists.find((l) => l.id === id)!]));

describe('the builder once it has started', () => {
  it('lifts the inert the page’s inline script put on it', async () => {
    await act(async () => void render(<BookBuilder themes={wordListIndex()} initialLists={initialLists} buildYear={2026} />));
    expect(document.querySelector<HTMLElement>('[data-builder]')?.inert).toBe(false);
  });
});
