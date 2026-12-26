// @vitest-environment happy-dom
import { act, fireEvent, render, screen } from '@testing-library/preact';
import { describe, expect, it, vi } from 'vitest';
import { IMPORT_LIMITS } from '@lib/book/import';
import { SAMPLE_THEMES } from '@lib/tools/builder';
import { loadWordLists, wordListIndex } from '@lib/wordlists/catalog';
import BookBuilder from './BookBuilder';
import { IMPORT_DELAY_MS } from './ImportPanel';
import { state } from './state';

const lists = loadWordLists();
const initialLists = Object.fromEntries(SAMPLE_THEMES.map((id) => [id, lists.find((l) => l.id === id)!]));
const WORDS = 'lion\ntiger\nzebra\nmonkey\nparrot\ngiraffe\nox';

// One visit in order: the island keeps module state.
describe('importing words in the book builder', () => {
  vi.useFakeTimers();
  render(<BookBuilder themes={wordListIndex()} initialLists={initialLists} buildYear={2026} />);
  const button = (name: string | RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement;
  // Several turns: the typing pause, then the spoken summary and the book's layout each follow a render.
  const settle = async () => {
    for (let i = 0; i < 3; i++) await act(async () => void (await vi.advanceTimersByTimeAsync(IMPORT_DELAY_MS + 10)));
  };
  const paste = async (text: string) => {
    fireEvent.input(document.getElementById('builder-import-text')!, { target: { value: text } });
    await settle();
  };
  const preview = () => document.querySelector('[data-import-preview]')?.textContent ?? '';
  const sections = () => state.spec.value.sections;

  it('opens from its button with the box focused, saying nothing is uploaded', async () => {
    const before = state.spec.value;
    fireEvent.click(button('Import words'));
    await settle();
    expect(button('Import words').getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement?.id).toBe('builder-import-text');
    expect(document.body.textContent).toContain('nothing is uploaded');
    expect(button('Import').disabled).toBe(true);
    expect(state.spec.value).toBe(before);
  });

  it('previews words and skipped rows, and changes nothing until confirmed', async () => {
    const before = state.spec.value;
    await paste(WORDS);
    expect(preview()).toContain('6 words to import');
    expect(preview()).toContain('Row 7, “ox”: too short');
    expect(preview()).toContain('uses theme lists');
    expect(screen.getAllByRole('status').map((s) => s.textContent).join(' ')).toContain('6 words will be imported. 1 entry will be skipped.');
    expect(state.spec.value).toBe(before);
    fireEvent.click(button('Import 6 words'));
    await settle();
    expect(sections()[0]).toMatchObject({ words: { source: 'custom', list: WORDS.split('\n').slice(0, 6) } });
    expect(document.activeElement?.id).toBe('builder-import-undo');
    expect((document.querySelector('textarea[name="builder-s1-words"]') as HTMLTextAreaElement).value).toContain('giraffe');
  });

  it('offers add or replace over words already there, and undoes', async () => {
    fireEvent.click(button('Import words'));
    await settle();
    await paste('walrus');
    expect(preview()).toContain('1 word to import');
    fireEvent.click(document.getElementById('builder-import-mode-replace')!);
    await settle();
    expect(preview()).toContain('This replaces the 6 words');
    fireEvent.click(button('Cancel'));
    await settle();
    expect(document.activeElement?.id).toBe('builder-import-toggle');
    fireEvent.click(button('Undo import'));
    await settle();
    expect(sections()[0]).toMatchObject({ words: { source: 'themes' } });
    expect(screen.queryByRole('button', { name: 'Undo import' })).toBeNull();
  });

  it('reads a themed file into new sections', async () => {
    fireEvent.click(button('Import words'));
    await settle();
    const rows = ['Zoo', 'Farm'].flatMap((t) => ['horse', 'sheep', 'goose', 'otter', 'camel'].map((w) => `${t},${w}`));
    const file = new File([`\uFEFFtheme,word\r\n${rows.join('\r\n')}\r\n`], 'themes.csv', { type: 'text/csv' });
    const input = document.querySelector<HTMLInputElement>('[data-import-file]')!;
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    await act(async () => void fireEvent.change(input));
    await settle();
    expect(preview()).toContain('10 words to import into 2 new sections');
    fireEvent.click(button('Import 10 words'));
    await settle();
    expect(sections().map((s) => s.title)).toEqual(['Word Search', 'Sudoku', 'Zoo', 'Farm']);
    expect(sections()[2]).toMatchObject({ count: 10, gridSize: 13, words: { source: 'custom' } });
  });

  it('refuses a file that is not UTF-8 or too large, and says so', async () => {
    fireEvent.click(button('Import words'));
    await settle();
    const input = document.querySelector<HTMLInputElement>('[data-import-file]')!;
    const choose = async (file: File) => {
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      await act(async () => void fireEvent.change(input));
      await settle();
    };
    await choose(new File([new Uint8Array([0x63, 0x61, 0x66, 0xe9])], 'latin.csv'));
    expect(screen.getByRole('alert').textContent).toContain('isn’t UTF-8');
    await choose(new File(['a'.repeat(IMPORT_LIMITS.bytes + 1)], 'big.txt'));
    expect(screen.getByRole('alert').textContent).toContain('too large');
  });
});
