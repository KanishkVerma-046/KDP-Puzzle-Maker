// @vitest-environment happy-dom
import { act, fireEvent, render, waitFor } from '@testing-library/preact';
import { describe, expect, it, vi } from 'vitest';
import { serializeSpec } from '@lib/book/spec';
import { bookPageList } from '@lib/book/page-drawing';
import { otf } from '@lib/pdf/__tests__/seller-fonts';
import { svgPage } from '@lib/pdf/svg-writer';
import { SAMPLE_THEMES, sampleBook } from '@lib/tools/builder';
import { loadWordLists, wordListIndex } from '@lib/wordlists/catalog';
import { BookPageSvg } from './BookPageSvg';
import BookBuilder from './BookBuilder';
import { LAYOUT_DELAY_MS, state } from './state';

const pdf = vi.hoisted(() => ({ exports: [] as unknown[] }));
vi.mock('@components/generator/pdf-download', async () => {
  const { readSellerFont } = await import('@lib/pdf/read-font');
  return {
    prefetchPdf: () => {},
    saveFile: () => {},
    readBookFont: ({ bytes, fileName }: { bytes: ArrayBuffer; fileName: string }) => readSellerFont(new Uint8Array(bytes), fileName),
    exportBookPdf: async (spec: unknown, options: unknown) => {
      pdf.exports.push({ spec, options });
      return { blob: new Blob(), fileName: 'book.pdf' };
    },
  };
});

const lists = loadWordLists();
const initialLists = Object.fromEntries(SAMPLE_THEMES.map((id) => [id, lists.find((l) => l.id === id)!]));
const file = (bytes: Uint8Array, name: string) => new File([bytes as Uint8Array<ArrayBuffer>], name);

// The island keeps module state, so this file walks through one visit in order.
describe('the seller’s own font (R14)', () => {
  render(<BookBuilder themes={wordListIndex()} initialLists={initialLists} buildYear={2026} />);
  const button = (label: string) => [...document.querySelectorAll('button')].find((b) => b.textContent!.includes(label));
  const choose = (chosen: File) => {
    const input = document.querySelector<HTMLInputElement>('[data-font-file]')!;
    Object.defineProperty(input, 'files', { value: [chosen], configurable: true });
    fireEvent.change(input);
  };
  const before = () => serializeSpec(sampleBook());

  it('says where the file stays and what licence it needs', () => {
    const text = document.body.textContent!;
    expect(text).toContain('nothing is uploaded');
    expect(text).toContain('licence lets you embed it');
    expect(button('Choose a font file')!.getAttribute('aria-describedby')).toBe('builder-title-font-hint');
    expect(button('Remove font')).toBeUndefined();
  });

  it('says why a file can’t be used, and changes nothing', async () => {
    choose(file(new TextEncoder().encode('wOFF and more'), 'web.woff'));
    await waitFor(() => expect(document.body.textContent).toContain('WOFF web fonts aren’t supported'));
    expect(serializeSpec(state.spec.value)).toBe(before());
    expect(button('Choose a font file')!.hasAttribute('disabled')).toBe(false);
  });

  it('uses a chosen font, changing nothing but its name in the book', async () => {
    const pages = state.layout.value!.pageCount;
    choose(file(otf(), 'Mine.otf'));
    await waitFor(() => expect(document.body.textContent).toContain('(Mine.otf)'), { timeout: 10_000 });
    expect(state.spec.value).toEqual({ ...sampleBook(), titleFont: 'Mine.otf' });
    expect(state.layout.value!.pageCount).toBe(pages);
    expect(state.blocking.value).toEqual([]);
  });

  it('draws it in the preview as the PDF’s own glyphs', () => {
    const layout = state.layout.value!;
    const page = layout.pages[0]!;
    const { list, missing } = bookPageList(layout, page, { year: 2026, puzzle: () => undefined });
    const { container } = render(<BookPageSvg page={svgPage(list)} label="Page 1" missing={missing} isFailed={() => false} guides={null} number={1} side="right" />);
    const own = container.querySelectorAll('[data-text]');
    expect(own.length).toBeGreaterThan(0);
    expect(own[0]!.querySelectorAll('path').length).toBeGreaterThan(3);
  });

  it('sends the font with the export', async () => {
    await act(() => state.exportPdf());
    expect(pdf.exports.at(-1)).toMatchObject({ spec: { titleFont: 'Mine.otf' }, options: { font: { fileName: 'Mine.otf' } } });
  });

  it('asks for the file again when a book names one that isn’t loaded, and won’t export', async () => {
    await act(async () => state.readSettings(file(new TextEncoder().encode(serializeSpec({ ...sampleBook(), titleFont: 'Other.ttf' })), 'book.json')));
    await act(() => state.replaceBook());
    expect(document.body.textContent).toContain('Choose your font again');
    expect(state.blocking.value.map((i) => i.code)).toEqual(['font-missing']);
    const exported = pdf.exports.length;
    await act(() => state.exportPdf());
    expect(pdf.exports).toHaveLength(exported);
  });

  it('removing it gives back exactly the book without one', async () => {
    fireEvent.click(button('Remove font')!);
    await act(async () => void (await new Promise((r) => setTimeout(r, LAYOUT_DELAY_MS + 50))));
    expect(serializeSpec(state.spec.value)).toBe(before());
    expect(state.blocking.value).toEqual([]);
    expect(state.layout.value!.face).toBeUndefined();
    await act(() => state.exportPdf());
    expect((pdf.exports.at(-1) as { options: object }).options).not.toHaveProperty('font');
  });
});
