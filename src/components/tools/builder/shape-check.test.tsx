// @vitest-environment happy-dom
import { signal } from '@preact/signals';
import { act, fireEvent, render, screen } from '@testing-library/preact';
import { describe, expect, it, vi } from 'vitest';
import { layoutBook } from '@lib/book/layout';
import { defaultBookSpec, defaultSection, type SectionSpec } from '@lib/book/spec';
import { sectionId } from '@lib/tools/builder';
import { loadWordLists, wordListIndex } from '@lib/wordlists/catalog';
import type { PuzzleItem, PuzzleItemError } from '@lib/workers/protocol';

// The puzzle worker, run here instead.
vi.mock('@lib/workers/client', async (importOriginal) => {
  const { runJob } = await import('@lib/workers/run-job');
  return {
    ...(await importOriginal<object>()),
    createPuzzleClient: () => ({
      async run(job: Parameters<typeof runJob>[0], callbacks: { onItem?: (item: PuzzleItem) => void; onItemError?: (error: PuzzleItemError) => void } = {}) {
        const results: (PuzzleItem | PuzzleItemError)[] = [];
        await Promise.resolve();
        await runJob(
          job,
          (event) => {
            if (event.type === 'item') (results.push(event), callbacks.onItem?.(event));
            if (event.type === 'item-error') (results.push(event), callbacks.onItemError?.(event));
          },
          () => false,
        );
        return results;
      },
      dispose() {},
    }),
  };
});

const exportBookPdf = vi.fn();
vi.mock('@components/generator/pdf-download', async (importOriginal) => ({ ...(await importOriginal<object>()), exportBookPdf }));

const { default: BookBuilder } = await import('./BookBuilder');
const { state } = await import('./state');
const { createShapeCheck } = await import('./shape-check');

const initialLists = Object.fromEntries(loadWordLists().map((l) => [l.id, l]));
const LONG = ['Butterfly', 'Crocodile', 'Porcupine', 'Alligator', 'Chameleon', 'Armadillo', 'Partridge', 'Barracuda', 'Jellyfish', 'Salamander', 'Rhinoceros', 'Chimpanzee'];
const section = (patch: object) => ({ ...defaultSection('wordsearch', 's1'), count: 24, gridSize: 13, wordsPerPuzzle: 12, shape: 'star', ...patch }) as SectionSpec;

// The island's modules keep their state: one walk through, in order.
describe('a shaped word search whose words may not fit', () => {
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;

  const checked = async () => {
    await act(async () => await new Promise((r) => setTimeout(r, 300)));
    await vi.waitFor(() => expect(state.checking.value).toBe(false), { timeout: 20_000 });
  };

  it('refuses the seller’s own words at the field, before any export', async () => {
    render(<BookBuilder themes={wordListIndex()} initialLists={initialLists} buildYear={2026} />);
    state.update({ sections: [section({ words: { source: 'custom', list: LONG } })] });
    await checked();
    expect(state.blocking.value.map((i) => i.code)).toEqual(['shape-words']);
    expect(state.fieldError(sectionId('s1', 'wordsPerPuzzle'))).toContain('puzzles 1–24 can’t fit their words');
    expect(screen.queryByText('Ready to export')).toBeNull();
    const [button] = screen.getAllByRole('button', { name: /Export PDF/ }) as HTMLButtonElement[];
    expect(button!.disabled).toBe(true);
    await act(async () => void (await state.exportPdf()));
    expect(exportBookPdf).not.toHaveBeenCalled();
    expect(document.activeElement?.id).toBe(sectionId('s1', 'wordsPerPuzzle'));
  });

  it('waits for the check when Export is pressed first', async () => {
    state.update({ sections: [section({ words: { source: 'custom', list: [...LONG].reverse() } })] });
    await act(async () => void (await state.exportPdf()));
    expect(exportBookPdf).not.toHaveBeenCalled();
    expect(state.exporting.value).toBe(false);
    expect(state.blocking.value.map((i) => i.code)).toEqual(['shape-words']);
  });

  it('says why “New puzzle” can’t replace one that couldn’t be made', async () => {
    const first = state.layout.value!.pages.find((p) => p.kind === 'puzzles')!.number;
    const { BookPreview, preview } = await import('./BookPreview');
    if (!screen.queryByRole('region', { name: /Book pages/ })) render(<BookPreview />);
    await act(async () => preview.goTo(first));
    await act(async () => await preview.whenIdle());
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'New puzzle for Puzzle 1' })));
    expect(document.getElementById('builder-preview-replace-status')!.textContent).toContain('Puzzle 1 couldn’t be made with these settings');
  });

  it('lets a theme section export, and says that some puzzles take fewer words', async () => {
    state.update({ sections: [section({ words: { source: 'themes', themes: ['nostalgia'] } })] });
    await checked();
    expect(state.blocking.value).toEqual([]);
    expect(document.body.textContent).toMatch(/puzzles take fewer than 12 words so they fit the star shape/);
    expect(document.body.textContent).toContain('a puzzle takes fewer of the theme’s words when they don’t all fit');
  });

  it('starts no worker and makes nothing for a square book', async () => {
    const createClient = vi.fn();
    const check = createShapeCheck({ lists: signal(initialLists), createClient });
    check.update(layoutBook({ ...defaultBookSpec(), sections: [section({ shape: undefined })] }, { wordLists: initialLists }));
    expect(createClient).not.toHaveBeenCalled();
    expect(check.checking.value).toBe(false);
  });

  it('checks nothing for a square', async () => {
    state.update({ sections: [section({ shape: undefined, words: { source: 'themes', themes: ['nostalgia'] } })] });
    await checked();
    expect(state.issues.value.filter((i) => i.code.startsWith('shape'))).toEqual([]);
  });
});
