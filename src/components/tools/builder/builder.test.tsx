// @vitest-environment happy-dom
import { act, fireEvent, render, screen } from '@testing-library/preact';
import { describe, expect, it, vi } from 'vitest';
import { SAMPLE_THEMES } from '@lib/tools/builder';
import { loadWordLists, wordListIndex } from '@lib/wordlists/catalog';
import BookBuilder from './BookBuilder';
import { LAYOUT_DELAY_MS, state, UNDO_MS } from './state';

const lists = loadWordLists();
const initialLists = Object.fromEntries(SAMPLE_THEMES.map((id) => [id, lists.find((l) => l.id === id)!]));

// The island keeps module state, so this file walks through one visit in order.
describe('book builder island', () => {
  vi.useFakeTimers();
  render(<BookBuilder themes={wordListIndex()} initialLists={initialLists} buildYear={2026} />);
  const headings = () => [...document.querySelectorAll('ol h3')].map((h) => h.textContent);
  const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
  const exportButtons = () => screen.getAllByRole('button', { name: /Export PDF/ }) as HTMLButtonElement[];
  const status = () => [...document.querySelectorAll('[role="status"]')].map((s) => s.textContent).join(' ');
  const settle = () => act(async () => void vi.advanceTimersByTime(LAYOUT_DELAY_MS + 10));
  const radio = (name: string, value: string) => document.getElementById(`${name}-${value}`) as HTMLInputElement;

  it('starts with the sample book, ready to export', () => {
    expect(headings()).toEqual(['Section 1: Word search', 'Section 2: Sudoku']);
    expect(document.body.textContent).toContain('Ready to export');
    expect(exportButtons().every((b) => !b.disabled)).toBe(true);
    // Hints name the page size in plain words: never “in in” or “in pages”.
    expect(document.body.textContent).toContain('a large-print 8.5 × 11 in book');
    expect(document.body.textContent).not.toMatch(/\bin\s+(in|pages)\b/);
  });

  it('adds a section from the type buttons and moves focus to it', async () => {
    button('Maze').focus();
    fireEvent.click(button('Maze'));
    await settle();
    expect(headings()).toEqual(['Section 1: Word search', 'Section 2: Sudoku', 'Section 3: Maze']);
    expect(document.activeElement?.id).toBe('builder-s3');
    expect(status()).toContain('Section 3 (Maze) added.');
  });

  it('moves a section with its buttons, keeping focus on the pressed button', async () => {
    button('Move section 3 up').focus();
    fireEvent.click(button('Move section 3 up'));
    await settle();
    expect(headings()).toEqual(['Section 1: Word search', 'Section 2: Maze', 'Section 3: Sudoku']);
    expect(document.activeElement?.id).toBe('builder-s3-up');
    fireEvent.click(button('Move section 2 up'));
    await settle();
    // At the top the up button is disabled, so focus goes to the down button.
    expect(headings()[0]).toBe('Section 1: Maze');
    expect(document.activeElement?.id).toBe('builder-s3-down');
    expect(status()).toContain('Section 1 (Maze) moved to position 1 of 3.');
  });

  it('removes a section with an Undo that puts it back in its place', async () => {
    fireEvent.click(button('Remove section 2'));
    await settle();
    expect(headings()).toEqual(['Section 1: Maze', 'Section 2: Sudoku']);
    expect(document.activeElement?.id).toBe('builder-undo');
    expect(status()).toContain('Section 2 (Word Search) removed.');
    // Focus holds the Undo past its time.
    await act(async () => void vi.advanceTimersByTime(UNDO_MS + 1000));
    fireEvent.click(button('Undo'));
    await settle();
    expect(headings()).toEqual(['Section 1: Maze', 'Section 2: Word search', 'Section 3: Sudoku']);
    expect(document.activeElement?.id).toBe('builder-s1');
    // Unattended, the Undo goes after its time and focus stays in the list.
    fireEvent.click(button('Remove section 3'));
    await settle();
    (document.activeElement as HTMLElement).blur();
    await act(async () => void vi.advanceTimersByTime(UNDO_MS + 10));
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    fireEvent.click(button('Sudoku'));
    await settle();
    expect(headings()).toEqual(['Section 1: Maze', 'Section 2: Word search', 'Section 3: Sudoku']);
  });

  it('offers only the counts per page and solutions per page that fit', async () => {
    // Large print 8.5 × 11: word searches fit one a page.
    expect(radio('builder-s1-per-page', '2').disabled).toBe(true);
    expect(radio('builder-s1-per-page', '4').disabled).toBe(true);
    const solutions = () => [...document.querySelectorAll<HTMLOptionElement>('select[name="solutionsPerPage"] option')].map((o) => o.value);
    const largePrint = solutions();
    expect(largePrint.length).toBeLessThan(9);
    fireEvent.click(document.getElementById('builder-large-print')!);
    await settle();
    expect(radio('builder-s1-per-page', '4').disabled).toBe(false);
    expect(solutions().length).toBeGreaterThan(largePrint.length);
    fireEvent.click(document.getElementById('builder-large-print')!);
    await settle();
  });

  it('disables Export while an issue blocks it, and points to the field', async () => {
    const title = document.getElementById('builder-title') as HTMLInputElement;
    fireEvent.input(title, { target: { value: 'Puzzles ✓' } });
    await settle();
    expect(exportButtons().every((b) => b.disabled)).toBe(true);
    expect(document.getElementById('builder-title-error')?.textContent).toContain('“✓”');
    fireEvent.click(button('1 issue to fix'));
    await settle();
    expect(document.activeElement).toBe(title);
    fireEvent.input(title, { target: { value: 'Puzzles' } });
    await settle();
    expect(exportButtons().every((b) => !b.disabled)).toBe(true);
  });

  it('gives one section new puzzles and says the others keep theirs', async () => {
    fireEvent.click(document.querySelectorAll('[id$="-reroll"]')[1]!);
    await settle();
    expect(status()).toContain('Section 2 (Word Search): new puzzles. The other sections keep theirs.');
  });

  it('switches a sudoku section to 4 × 4: easy and medium only, the mix kept to those two, up to 288 puzzles (T20b)', async () => {
    const id = state.spec.value.sections.find((s) => s.type === 'sudoku')!.id;
    const level = () => document.querySelector(`select[name="builder-${id}-difficulty"]`) as HTMLSelectElement;
    fireEvent.change(level(), { target: { value: 'easy-hard' } });
    await settle();
    fireEvent.click(radio(`builder-${id}-size`, '4'));
    await settle();
    const section = state.spec.value.sections.find((s) => s.id === id)!;
    expect(section).toMatchObject({ type: 'sudoku', size: 4, difficulty: { easy: 50, medium: 50 } });
    expect([...level().options].map((o) => o.value)).toEqual(['easy', 'medium', 'easy-medium']);
    expect((document.getElementById(`builder-${id}-count`) as HTMLInputElement).max).toBe('288');
    expect(exportButtons().every((b) => !b.disabled)).toBe(true);
    fireEvent.click(radio(`builder-${id}-size`, '9'));
    await settle();
  });

  it('while exporting: a labelled spinner, the progress bar and one Cancel', async () => {
    await act(async () => void (state.exporting.value = true));
    expect(document.getElementById('builder-export')?.textContent).toBe('Making your book…');
    expect(screen.getByRole('progressbar')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Cancel' })).toHaveLength(1);
    await act(async () => void (state.exporting.value = false));
  });
});
