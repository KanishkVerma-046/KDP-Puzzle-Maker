// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CoverTemplateDownloads } from './CoverTemplateDownloads';

const saved = vi.hoisted(() => [] as { blob: Blob; name: string }[]);
vi.mock('@components/generator/save-file', () => ({
  saveFile: (blob: Blob, name: string) => saved.push({ blob, name }),
}));

const book = { trim: '6x9', pageCount: 120, paper: 'black-white' as const };

afterEach(cleanup);

describe('CoverTemplateDownloads', () => {
  it('offers PDF, both PNGs and SVG under a heading, with the PNG pixel size', () => {
    render(<CoverTemplateDownloads id="t" variant="block" book={book} />);
    expect(screen.getByRole('heading', { name: 'Download cover template' })).toBeTruthy();
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['PDF', 'PNG on white', 'Transparent PNG', 'SVG']);
    expect(document.body.textContent).toContain('PNGs are 3757 × 2775 px at 300 DPI');
  });

  it('folds into a disclosure in the builder and planner (PDF and PNGs)', () => {
    render(<CoverTemplateDownloads id="t" variant="disclosure" book={{ trim: '8.5x11', pageCount: 100, paper: 'black-cream' }} />);
    expect(document.querySelector('summary')!.textContent).toBe('Download cover template (PDF / PNG)');
    expect(screen.getAllByRole('button', { hidden: true }).map((b) => b.textContent)).toEqual(['PDF', 'PNG on white', 'Transparent PNG']);
    expect(document.body.textContent).toContain('5250 × 3375 px');
  });

  it('makes the SVG on click and saves it under its file name', async () => {
    render(<CoverTemplateDownloads id="t" variant="block" book={book} />);
    fireEvent.click(screen.getByRole('button', { name: 'SVG' }));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]!.name).toBe('kdp-cover-template-6x9-120-pages-white.svg');
    expect(saved[0]!.blob.type).toBe('image/svg+xml');
    await waitFor(() => expect(document.querySelector('p[role="status"]')!.textContent).toBe('kdp-cover-template-6x9-120-pages-white.svg is downloading.'));
  });
});
