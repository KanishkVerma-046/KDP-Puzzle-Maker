// @vitest-environment happy-dom
import { act, fireEvent, render, screen } from '@testing-library/preact';
import { describe, expect, it, vi } from 'vitest';
import { defaultBookSpec, defaultSection, type SectionSpec } from '@lib/book/spec';
import { loadWordLists, wordListIndex } from '@lib/wordlists/catalog';
import type { PuzzleItem } from '@lib/workers/protocol';

// The puzzle worker, run here instead.
vi.mock('@lib/workers/client', async (importOriginal) => {
  const { runJob } = await import('@lib/workers/run-job');
  return {
    ...(await importOriginal<object>()),
    createPuzzleClient: () => ({
      async run(job: Parameters<typeof runJob>[0], callbacks: { onItem?: (item: PuzzleItem) => void } = {}) {
        const items: PuzzleItem[] = [];
        await runJob(job, (event) => void (event.type === 'item' && (items.push(event), callbacks.onItem?.(event))), () => false);
        return items;
      },
      dispose() {},
    }),
  };
});

const { BookPreview, preview } = await import('./BookPreview');
const { state } = await import('./state');

const initialLists = Object.fromEntries(loadWordLists().map((l) => [l.id, l]));

// The island's modules keep their state: one walk through, in order.
describe('replacing a puzzle from the preview', () => {
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  state.init({ themes: wordListIndex(), initialLists, buildYear: 2026 });
  state.update({
    largePrint: false,
    sections: [{ ...defaultSection('sudoku', 's1'), count: 6, perPage: 2, difficulty: { easy: 50, medium: 50 }, order: 'easiest-first' } as SectionSpec],
    seed: defaultBookSpec().seed,
  });

  const stage = () => document.querySelector('[data-preview-stage]')!.innerHTML;
  const status = () => document.getElementById('builder-preview-replace-status')!.textContent;
  const section = () => state.spec.value.sections[0]!;
  const button = (name: string) => screen.queryByRole('button', { name }) as HTMLButtonElement | null;
  const settle = () => act(async () => await preview.whenIdle());
  const click = async (name: string) => {
    const el = button(name)!;
    el.focus();
    await act(async () => void fireEvent.click(el));
    await vi.waitFor(() => expect(status()).not.toMatch(/^Making/));
    await settle();
  };

  it('offers “New puzzle” for each puzzle on the pages in view, and none elsewhere', async () => {
    await new Promise((r) => setTimeout(r, 250));
    render(<BookPreview />);
    expect(button('New puzzle for Puzzle 1')).toBeNull();
    const first = state.layout.value!.pages.find((p) => p.kind === 'puzzles')!.number;
    await act(async () => preview.goTo(first));
    await settle();
    expect(button('New puzzle for Puzzle 1')).not.toBeNull();
    expect(button('New puzzle for Puzzle 2')).not.toBeNull();
    expect(button('New puzzle for Puzzle 3')).toBeNull();
    expect(document.querySelector('[data-replace]')!.textContent).toContain('same level and the same place');
    expect(button('Undo new puzzle for Puzzle 2')).toBeNull();
  });

  it('replaces that puzzle, keeps focus, and undoes it', async () => {
    const before = stage();
    await click('New puzzle for Puzzle 2');
    expect(status()).toBe('Puzzle 2 has a new puzzle and a new answer. The other puzzles are unchanged.');
    expect(section().replaced).toHaveLength(1);
    const after = stage();
    expect(after).not.toBe(before);
    expect(document.activeElement).toBe(button('New puzzle for Puzzle 2'));

    await click('Undo new puzzle for Puzzle 2');
    expect(stage()).toBe(before);
    expect(section()).not.toHaveProperty('replaced');
    expect(status()).toBe('Puzzle 2: its earlier puzzle is back.');
    expect(button('Undo new puzzle for Puzzle 2')).toBeNull();
    await vi.waitFor(() => expect(document.activeElement).toBe(button('New puzzle for Puzzle 2')));
  });

  it('keeps its message when the preview is worked out again for the same book', async () => {
    await click('New puzzle for Puzzle 1');
    const said = status();
    await act(async () => {
      // As a late list or layout does: a new plan, the same book.
      state.lists.value = { ...state.lists.value };
      await new Promise((r) => setTimeout(r, 100));
    });
    await settle();
    expect(status()).toBe(said);
    await click('Undo new puzzle for Puzzle 1');
  });

  it('undoes one replacement without touching a later one', async () => {
    await click('New puzzle for Puzzle 1');
    const one = section().replaced![0];
    await click('New puzzle for Puzzle 2');
    await click('Undo new puzzle for Puzzle 1');
    expect(section().replaced).toHaveLength(1);
    expect(section().replaced![0]!.puzzle).not.toBe(one!.puzzle);
  });

  it('gives another puzzle, not the one just undone, when asked again', async () => {
    const newest = () => section().replaced!.at(-1)!.takes.at(-1)!;
    await click('New puzzle for Puzzle 1');
    const first = newest();
    await click('Undo new puzzle for Puzzle 1');
    await click('New puzzle for Puzzle 1');
    expect(newest()).toBeGreaterThan(first);
  });

  it('says so when Undo is pressed while another puzzle is being made', async () => {
    await act(async () => {
      fireEvent.click(button('New puzzle for Puzzle 2')!);
      fireEvent.click(button('Undo new puzzle for Puzzle 1')!);
    });
    expect(status()).toBe('One change at a time: try again in a moment.');
    await vi.waitFor(() => expect(status()).toMatch(/^Puzzle 2 has a new puzzle/));
    await settle();
  });

  it('says when a change to the section puts a replaced puzzle back', async () => {
    expect(section().replaced!.length).toBeGreaterThan(0);
    await act(async () => {
      state.updateSection('s1', { difficulty: 'hard' } as Partial<SectionSpec>);
      await new Promise((r) => setTimeout(r, 300));
    });
    expect(status()).toMatch(/^Section 1: after that change, (a replacement no longer applies|\d replacements no longer apply)\.$/);
    await act(async () => {
      state.updateSection('s1', { difficulty: { easy: 50, medium: 50 } } as Partial<SectionSpec>);
      await new Promise((r) => setTimeout(r, 300));
    });
    expect(status()).toBe('');
    await settle();
  });

  const after = async (change: () => unknown) => {
    await act(async () => {
      await change();
      await new Promise((r) => setTimeout(r, 300));
    });
    await settle();
  };
  const firstPuzzles = async () => {
    await act(async () => preview.goTo(state.layout.value!.pages.find((p) => p.kind === 'puzzles')!.number));
    await settle();
  };

  it('says a replaced puzzle left the book when the count drops below it', async () => {
    await firstPuzzles();
    await click('New puzzle for Puzzle 1');
    await click('New puzzle for Puzzle 2');
    const count = section().count;
    const last = Math.max(...section().replaced!.map((e) => e.puzzle));
    expect(last).toBeGreaterThan(1);
    await after(() => state.updateSection('s1', { count: last - 1 }));
    expect(status()).toContain('no longer in the book');
    expect(status()).not.toContain('first made');
    await after(() => state.updateSection('s1', { count }));
  });

  it('says nothing of replaced puzzles when another book is opened', async () => {
    const other = async () => {
      await after(() => state.update({ sections: [{ ...defaultSection('sudoku', 's1'), count: 6, perPage: 2 } as SectionSpec] }));
      await firstPuzzles();
      await click('New puzzle for Puzzle 1');
      expect(status()).toContain('has a new puzzle');
    };
    await other();
    await after(() => state.startOver());
    expect(status()).toBe('');
    await other();
    const file = new File([JSON.stringify({ specVersion: 1, sections: [{ type: 'sudoku', count: 6, perPage: 2 }] })], 'other.json');
    await after(() => state.readSettings(file));
    await after(() => state.replaceBook());
    expect(status()).toBe('');
  });

  it('changes nothing for a book that has moved on, or with nothing to undo', async () => {
    await firstPuzzles();
    await click('New puzzle for Puzzle 1');
    const { puzzle, of } = section().replaced![0]!;
    const spec = state.spec.value;
    expect(state.replacePuzzle('s1', puzzle, 'stale', 9)).toBe(false);
    expect(state.replacePuzzle('gone', puzzle, of, 9)).toBe(false);
    expect(state.undoPuzzle('s1', puzzle, 'stale')).toBe(false);
    expect(state.spec.value).toBe(spec);
    preview.dispose();
  });
});
