// @vitest-environment happy-dom
import { act, fireEvent, render, screen } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { SAMPLE_THEMES } from '@lib/tools/builder';
import { loadWordLists, wordListIndex } from '@lib/wordlists/catalog';
import { BookPreview, preview } from './BookPreview';
import { state } from './state';

const lists = loadWordLists();
const initialLists = Object.fromEntries(SAMPLE_THEMES.map((id) => [id, lists.find((l) => l.id === id)!]));

// The island's modules keep their state: one walk through the sample book, in order.
describe('the book preview', () => {
  // A phone-width window: single pages until a test switches spreads on.
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  state.init({ themes: wordListIndex(), initialLists, buildYear: 2026 });
  render(<BookPreview />);
  const layout = state.layout.value!;
  const stage = () => document.querySelector('[data-preview-stage]') as HTMLElement;
  const shownPages = () => [...document.querySelectorAll('[data-preview-stage] [data-page]')].map((el) => Number((el as HTMLElement).dataset.page));
  const status = () => document.getElementById('builder-preview-status')!.textContent;

  it('opens on the title page, one page at a time below the wide breakpoint', () => {
    expect(shownPages()).toEqual([1]);
    expect(screen.getByRole('img', { name: 'Page 1, right-hand page: Title page' })).toBeTruthy();
    expect((document.getElementById('builder-preview-first') as HTMLButtonElement).disabled).toBe(true);
  });

  it('turns pages with the arrow keys and announces each one', async () => {
    stage().focus();
    await act(() => void fireEvent.keyDown(stage(), { key: 'ArrowRight' }));
    expect(shownPages()).toEqual([2]);
    expect(status()).toBe(`Page 2 of ${layout.pageCount}: Copyright page`);
    await act(() => void fireEvent.keyDown(stage(), { key: 'End' }));
    expect(shownPages()).toEqual([layout.pageCount]);
    await act(() => void fireEvent.keyDown(stage(), { key: 'Home' }));
    expect(shownPages()).toEqual([1]);
  });

  it('jumps to the solutions, and shows a spread on wide screens', async () => {
    await act(() => void fireEvent.click(screen.getByRole('button', { name: 'Solutions' })));
    const solutions = layout.pages.find((p) => p.kind === 'solutions')!.number;
    expect(shownPages()).toEqual([solutions]);
    await act(() => void (preview.wide.value = true));
    const pages = shownPages();
    expect(pages).toContain(solutions);
    expect(pages).toHaveLength(2);
    // Left page even, right page odd.
    expect(pages[0]! % 2).toBe(0);
    expect([...document.querySelectorAll('[data-preview-stage] [data-side]')].map((el) => (el as HTMLElement).dataset.side)).toEqual(['left', 'right']);
    await act(() => void (preview.wide.value = false));
  });

  it('labels every page-map block, and marks blank pages with a pattern as well as a name', () => {
    const blocks = [...document.querySelectorAll('[data-map-page]')] as HTMLButtonElement[];
    expect(blocks).toHaveLength(layout.pageCount);
    for (const block of blocks) expect(block.getAttribute('aria-label')).toMatch(/^Page \d+: .+/);
    const blank = blocks.filter((b) => b.dataset.mapKind === 'blank');
    expect(blank.length).toBe(layout.pages.filter((p) => p.kind === 'blank').length);
    for (const b of blank) {
      expect(b.className).toContain('blank-hatch');
      expect(b.getAttribute('aria-label')).toMatch(/Blank page|Notes page/);
    }
    // One tab stop: the rest are reached with the arrow keys.
    expect(blocks.filter((b) => b.tabIndex === 0)).toHaveLength(1);
  });

  it('jumps to a page from the map', async () => {
    const target = Math.min(9, layout.pageCount);
    await act(() => void fireEvent.click(document.querySelector(`[data-map-page="${target}"]`)!));
    expect(shownPages()).toEqual([target]);
  });

  it('overlays the margins on demand, with a legend', async () => {
    expect(document.querySelector('[data-overlay]')).toBeNull();
    await act(() => void fireEvent.click(document.getElementById('builder-preview-margins')!));
    expect(document.querySelector('[data-overlay] [data-guide="gutter"]')).not.toBeNull();
    expect(document.querySelector('[data-margins-legend]')?.textContent).toContain('Gutter');
    preview.dispose();
  });
});
