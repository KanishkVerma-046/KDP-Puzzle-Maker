// @vitest-environment happy-dom
import { act, fireEvent, render } from '@testing-library/preact';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { exportBookPdf } from '@components/generator/pdf-download';
import { loadWordList } from '@lib/wordlists/load';
import { SAMPLE_THEMES, sampleBook } from '@lib/tools/builder';
import BookBuilder from './BookBuilder';
import { LAYOUT_DELAY_MS, state } from './state';

vi.mock('@components/generator/pdf-download', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@components/generator/pdf-download')>()),
  exportBookPdf: vi.fn(async () => ({ blob: new Blob(), fileName: 'book.pdf' })),
  prefetchPdf: vi.fn(),
  saveFile: vi.fn(),
}));

const settle = () => act(() => new Promise<void>((r) => setTimeout(r, LAYOUT_DELAY_MS + 50)));
const exportButtons = () => [...document.querySelectorAll('button')].filter((b) => b.textContent!.trim().startsWith('Export PDF'));
const count = () => document.getElementById('builder-s1-count') as HTMLInputElement;
const type = async (input: HTMLInputElement, ...values: string[]) => {
  await act(async () => void fireEvent.focus(input));
  for (const value of values) await act(async () => void fireEvent.input(input, { target: { value } }));
};

beforeAll(async () => {
  localStorage.clear();
  const themes = [...SAMPLE_THEMES];
  const lists = Object.fromEntries(await Promise.all(themes.map(async (id) => [id, await loadWordList(id)])));
  render(<BookBuilder themes={themes.map((id) => ({ id, title: lists[id]!.title, count: lists[id]!.words.length, audience: 'all' as const }))} initialLists={lists} buildYear={2026} />);
  await settle();
});

describe('a builder field showing an invalid value', () => {
  it('blocks export with a reason, and does not keep a half-typed value', async () => {
    const original = state.spec.value.sections[0]!.count;
    expect(original).toBe(sampleBook().sections[0]!.count);
    // Backspace over "40" passes through "4" before "" and "0".
    await type(count(), '4', '', '0');
    await settle();
    expect(count().value).toBe('0');
    expect(state.spec.value.sections[0]!.count).toBe(original);
    expect(exportButtons().every((b) => b.disabled)).toBe(true);
    expect(document.body.textContent).toContain('Section 1, Puzzles: use a whole number from 1 to 500.');
    expect(document.querySelector('[aria-label="Book summary"]')!.textContent).not.toContain('Ready to export');
    await act(() => state.exportPdf());
    expect(exportBookPdf).not.toHaveBeenCalled();
    await type(count(), '12');
    await settle();
    expect(state.spec.value.sections[0]!.count).toBe(12);
    expect(exportButtons().every((b) => !b.disabled)).toBe(true);
  });

  it('blocks export for a seed that is not one', async () => {
    const seed = document.getElementById('builder-seed') as HTMLInputElement;
    await type(seed, 'abc');
    expect(exportButtons().every((b) => b.disabled)).toBe(true);
    await act(() => state.exportPdf());
    expect(exportBookPdf).not.toHaveBeenCalled();
    await type(seed, '5');
    await settle();
    expect(exportButtons().every((b) => !b.disabled)).toBe(true);
  });

  it('stops blocking when the field goes away, and resets fields when the book is replaced', async () => {
    await type(count(), '0');
    await act(async () => state.startOver());
    await settle();
    expect(count().value).toBe(String(sampleBook().sections[0]!.count));
    expect(exportButtons().every((b) => !b.disabled)).toBe(true);
    await type(count(), '');
    await act(async () => state.removeSection('s1'));
    await settle();
    expect(exportButtons().every((b) => !b.disabled)).toBe(true);
  });

  it('keeps the last value that stood when more typing takes it out of range', async () => {
    await act(async () => state.startOver());
    await settle();
    await type(count(), '3', '30');
    await act(() => new Promise<void>((r) => setTimeout(r, 900)));
    await act(async () => void fireEvent.input(count(), { target: { value: '3000' } }));
    await settle();
    expect(state.spec.value.sections[0]!.count).toBe(30);
    expect(exportButtons().every((b) => b.disabled)).toBe(true);
  });

  it('names the section the field is in now after a move', async () => {
    await type(count(), '0');
    await act(async () => state.moveSection('s1', 1));
    await settle();
    expect(document.body.textContent).toContain('Section 2, Puzzles: use a whole number');
    await act(async () => state.startOver());
    await settle();
  });

  it('starts the seed field again when the book is replaced, even with the same seed', async () => {
    const seed = () => document.getElementById('builder-seed') as HTMLInputElement;
    await type(seed(), 'abc');
    expect(exportButtons().every((b) => b.disabled)).toBe(true);
    await act(async () => state.startOver());
    await settle();
    expect(seed().value).toBe(String(sampleBook().seed));
    expect(exportButtons().every((b) => !b.disabled)).toBe(true);
  });
});
