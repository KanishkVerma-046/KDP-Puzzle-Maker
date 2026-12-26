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

  const openAndPaste = async (value: string) => {
    fireEvent.click(button('Import words'));
    await settle();
    const remove = screen.queryByRole('button', { name: 'Remove file' });
    if (remove) fireEvent.click(remove);
    await paste(value);
  };
  const intoFirstSection = async () => {
    fireEvent.change(document.querySelector('select[name="importTarget"]')!, { target: { value: 's1' } });
    await settle();
  };
  const wordsBox = (id: string) => document.querySelector<HTMLTextAreaElement>(`textarea[name="builder-${id}-words"]`)!;

  it('stays usable after input too large to import', async () => {
    fireEvent.click(button('Cancel'));
    await settle();
    await openAndPaste('apple,'.repeat(150_000));
    expect(document.body.textContent).toContain('too many to import');
    expect(button('Import').disabled).toBe(true);
    await paste('walrus otter seal');
    expect(preview()).toContain('Before you import');
    fireEvent.click(button('Cancel'));
    await settle();
  });

  it('brings every ticked theme list back after switching from an import', async () => {
    const before = sections()[0];
    await openAndPaste('lion\ntiger\nzebra\nmonkey\nparrot');
    await intoFirstSection();
    fireEvent.click(button('Import 5 words'));
    await settle();
    expect(sections()[0]).toMatchObject({ words: { source: 'custom' } });
    fireEvent.click(document.getElementById('builder-s1-words-source-themes')!);
    await settle();
    expect((sections()[0] as { words: unknown }).words).toEqual((before as { words: unknown }).words);
  });

  it('withdraws Undo once the imported words are edited, keeping them', async () => {
    await openAndPaste('lion\ntiger\nzebra\nmonkey\nparrot\ngiraffe');
    await intoFirstSection();
    fireEvent.click(button('Import 6 words'));
    await settle();
    fireEvent.input(wordsBox('s1'), { target: { value: `${wordsBox('s1').value}\nwalrus\notter` } });
    await settle();
    expect(screen.queryByRole('button', { name: 'Undo import' })).toBeNull();
    expect(document.body.textContent).toContain('can no longer be undone');
    expect(wordsBox('s1').value).toContain('otter');
    fireEvent.click(button('Dismiss'));
    await settle();
  });

  it('never removes a section that took the id of an imported one', async () => {
    fireEvent.click(button(/^Remove section 4/));
    await settle();
    await openAndPaste(`theme,word\n${['lion', 'tiger', 'bear', 'wolf', 'zebra'].map((w) => `Sea,${w}`).join('\n')}`);
    fireEvent.click(button('Import 5 words'));
    await settle();
    const added = sections().at(-1)!.id;
    fireEvent.click(button(`Remove section ${sections().length}`));
    await settle();
    fireEvent.click(button('Word search'));
    await settle();
    expect(sections().at(-1)!.id).toBe(added);
    expect(screen.queryByRole('button', { name: 'Undo import' })).toBeNull();
    expect(sections()).toHaveLength(4);
  });

  const themed = `theme,word\n${['lantern', 'compass', 'anchor', 'harbour', 'voyage'].map((w) => `Port,${w}`).join('\n')}`;
  const change = async (act_: () => void) => {
    act_();
    await settle();
  };
  const trim = (value: string) => change(() => fireEvent.change(document.querySelector('select[name="trim"]')!, { target: { value } }));
  const largePrint = () => change(() => fireEvent.click(document.getElementById('builder-large-print')!));
  const importPort = async () => {
    await change(() => state.startOver());
    await openAndPaste(themed);
    fireEvent.click(button('Import 5 words'));
    await settle();
  };
  const spoken = () => screen.getAllByRole('status').map((s) => s.textContent).join(' ');
  const grid = () => (sections()[2] as { gridSize?: number } | undefined)?.gridSize;

  for (const [what, fit] of [
    ['a smaller trim size', () => trim('5x8')],
    ['large print off and on', async () => {
      await largePrint();
      await trim('5x8');
      await largePrint();
    }],
  ] as const) {
    it(`still undoes after auto-fit changes the added section (${what})`, async () => {
      await importPort();
      const imported = grid()!;
      await fit();
      expect(grid()).toBeLessThan(imported);
      fireEvent.click(button('Undo import'));
      await settle();
      expect(sections()).toHaveLength(2);
      expect(spoken()).toContain('Import undone.');
    });
  }

  it('never says an import was undone when it wasn’t', async () => {
    await importPort();
    // Changed behind the offer’s back, as no path in the page does.
    state.spec.value = { ...state.spec.value, sections: state.spec.value.sections.map((s) => (s.id === 's3' ? { ...s, count: 3 } : s)) };
    await settle();
    fireEvent.click(button('Undo import'));
    await settle();
    expect(sections()).toHaveLength(3);
    expect(spoken()).not.toContain('Import undone.');
    expect(document.body.textContent).toContain('can no longer be undone');
  });

  it('doesn’t repeat an earlier message after an import', async () => {
    await change(() => state.startOver());
    await change(() => state.removeSection('s1'));
    await change(() => state.undoRemove());
    expect(state.status.value).toContain('is back.');
    await openAndPaste(themed);
    fireEvent.click(button('Import 5 words'));
    await settle();
    expect(state.status.value).toBe('Imported 5 words. Undo import is available.');
  });

  it('drops the offer when another book is opened', async () => {
    await importPort();
    await change(() => state.startOver());
    expect(screen.queryByRole('button', { name: 'Undo import' })).toBeNull();
    await openAndPaste(themed);
    fireEvent.click(button('Import 5 words'));
    await settle();
    const file = new File([JSON.stringify({ specVersion: 1, sections: [{ type: 'maze' }] })], 'other.json');
    await act(async () => void (await state.readSettings(file)));
    await change(() => state.replaceBook());
    expect(screen.queryByRole('button', { name: 'Undo import' })).toBeNull();
  });
});
