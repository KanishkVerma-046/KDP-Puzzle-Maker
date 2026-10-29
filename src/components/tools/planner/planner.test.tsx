// @vitest-environment happy-dom
import { act, fireEvent, render, screen } from '@testing-library/preact';
import { describe, expect, it, vi } from 'vitest';
import PagePlanner from './PagePlanner';

// The island keeps module state, so this file walks through one visit in order.
describe('page count planner island', () => {
  window.history.replaceState(
    null,
    '',
    '/kdp-calculators?ref=nav&plan-sections=w50-2-6.s50-4-9.m20-1-4&plan-trim=8.5x11&plan-paper=cream#page-count-planner',
  );
  vi.useFakeTimers();
  render(<PagePlanner />);
  const text = () => document.body.textContent ?? '';
  const types = () => [...document.querySelectorAll<HTMLSelectElement>('select[id$="-type"]')].map((s) => s.value);
  const counts = () => [...document.querySelectorAll<HTMLInputElement>('input[id$="-count"]')];
  const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
  const status = () => [...document.querySelectorAll('[role="status"]')].map((s) => s.textContent);

  it('restores a mixed plan from the URL', () => {
    expect(types()).toEqual(['wordsearch', 'sudoku', 'maze']);
    expect(counts().map((c) => c.value)).toEqual(['50', '50', '20']);
    expect(text()).toContain('86\u00A0pages');
    expect(text()).toContain('Pages 33–45Sudoku: 50 puzzles, 4 per page (the last page has 2)');
  });

  it('moves a section with its buttons, keeping focus on the pressed button', () => {
    button('Move section 3 up').focus();
    fireEvent.click(button('Move section 3 up'));
    expect(types()).toEqual(['wordsearch', 'maze', 'sudoku']);
    expect(document.activeElement?.id).toBe('plan-s3-up');
    expect(status()).toContain('Maze moved to position 2 of 3.');
    fireEvent.click(button('Move section 2 up'));
    expect(types()).toEqual(['maze', 'wordsearch', 'sudoku']);
    // At the top, the up button is disabled, so focus goes to the down button.
    expect(button('Move section 1 up').disabled).toBe(true);
    expect(document.activeElement?.id).toBe('plan-s3-down');
    expect(window.location.search).toBe(
      '?ref=nav&plan-sections=m20-1-4.w50-2-6.s50-4-9&plan-trim=8.5x11&plan-paper=cream',
    );
    expect(window.location.hash).toBe('#page-count-planner');
  });

  it('keeps focus on the moved section’s button after editing a count', async () => {
    // Order is maze (id 3), word search (id 1), sudoku (id 2). In Chrome, editing a count
    // left an earlier render's effect to run between a move and its own render (focus was
    // lost); happy-dom's timing doesn't reproduce that, so the browser QA checks it too.
    fireEvent.input(counts()[2]!, { target: { value: '55' } });
    fireEvent.blur(counts()[2]!);
    const moveUp = document.getElementById('plan-s3-up') as HTMLButtonElement;
    const moveDown = document.getElementById('plan-s3-down') as HTMLButtonElement;
    moveDown.focus();
    fireEvent.click(moveDown);
    await act(async () => void vi.advanceTimersByTime(50));
    expect(types()).toEqual(['wordsearch', 'maze', 'sudoku']);
    expect(document.activeElement?.id).toBe('plan-s3-down');
    fireEvent.input(counts()[2]!, { target: { value: '50' } });
    fireEvent.blur(counts()[2]!);
    moveUp.focus();
    fireEvent.click(moveUp);
    await act(async () => void vi.advanceTimersByTime(50));
    expect(types()).toEqual(['maze', 'wordsearch', 'sudoku']);
    // At the top, up is disabled: focus is on down.
    expect(document.activeElement?.id).toBe('plan-s3-down');
  });

  it('adds a section, focusing its type, and updates the total live', () => {
    fireEvent.click(button('Add section'));
    expect(types()).toHaveLength(4);
    expect(document.activeElement?.id).toBe('plan-s4-type');
    expect(status()).toContain('Section 4 added: word search (section 4).');
    fireEvent.input(counts()[3]!, { target: { value: '10' } });
    expect(window.location.search).toContain('.w10-1-6');
  });

  it('removes a section, focusing the one that took its place', () => {
    fireEvent.click(button('Remove section 1'));
    expect(types()).toEqual(['wordsearch', 'sudoku', 'wordsearch']);
    expect(document.activeElement?.id).toBe('plan-s1-remove');
    expect(status()).toContain('Section 1 removed. 3 left.');
  });

  it('shows a count error once typing pauses, keeping the last plan until then', () => {
    const before = text().match(/(\d+)\u00A0pages/)![1];
    fireEvent.input(counts()[0]!, { target: { value: '' } });
    expect(text()).toContain(`${before}\u00A0pages`);
    act(() => void vi.advanceTimersByTime(1000));
    expect(counts()[0]!.getAttribute('aria-invalid')).toBe('true');
    expect(text()).toContain('Enter the number of puzzles.');
    expect(text()).toContain('No page count yet');
    fireEvent.input(counts()[0]!, { target: { value: '50' } });
    act(() => void vi.advanceTimersByTime(1000));
    expect(counts()[0]!.getAttribute('aria-invalid')).toBeNull();
  });

  it('links to the spine and cover calculators with the total, paper and trim', () => {
    const total = text().match(/(\d+)\u00A0pages/)![1];
    const spine = screen.getByRole('link', { name: 'Open in the spine calculator' }) as HTMLAnchorElement;
    const cover = screen.getByRole('link', { name: 'Open in the cover calculator' }) as HTMLAnchorElement;
    expect(spine.getAttribute('href')).toBe(`/kdp-spine-calculator?pages=${total}&paper=cream&trim=8.5x11`);
    expect(cover.getAttribute('href')).toBe(`/kdp-cover-calculator?trim=8.5x11&pages=${total}&paper=cream`);
  });

  it('turns front matter and right-hand starts off and on', () => {
    const total = () => Number(text().match(/(\d+)\u00A0pages/)![1]);
    const start = total();
    fireEvent.click(screen.getByLabelText('Start sections on a right-hand page'));
    expect(total()).toBeLessThanOrEqual(start);
    expect(window.location.search).toContain('plan-right=off');
    fireEvent.click(screen.getByLabelText('“This book belongs to” page'));
    expect(window.location.search).toContain('plan-front=tcbh');
  });

  it('shows a KDP limit problem with the limits and hides the calculator links', () => {
    fireEvent.input(counts()[0]!, { target: { value: '500' } });
    fireEvent.input(counts()[1]!, { target: { value: '500' } });
    fireEvent.input(counts()[2]!, { target: { value: '500' } });
    act(() => void vi.advanceTimersByTime(1000));
    expect(text()).toContain('KDP can’t print this page count');
    expect(text()).toMatch(/above the maximum of \d+/);
    expect(screen.queryByRole('link', { name: 'Open in the spine calculator' })).toBeNull();
  });
});
