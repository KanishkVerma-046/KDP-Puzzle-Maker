// @vitest-environment happy-dom
import { act, fireEvent, render, screen } from '@testing-library/preact';
import { describe, expect, it, vi } from 'vitest';
import { coverSize, getTrim } from '@lib/kdp';
import { coverDiagramDescription } from '@lib/tools/cover-diagram';
import CoverResult from './CoverResult';
import CoverSettings from './CoverSettings';

// The islands share module state, so this file walks through one visit in order.
describe('cover calculator islands', () => {
  window.history.replaceState(null, '', '/kdp-cover-calculator?trim=8.5x11&pages=100&paper=cream');
  vi.useFakeTimers();
  render(
    <>
      <CoverSettings />
      <CoverResult />
    </>,
  );
  const select = (label: string) => screen.getByLabelText(label) as HTMLSelectElement;
  const pagesInput = () => screen.getByLabelText('Page count') as HTMLInputElement;
  const descriptions = () => [...document.querySelectorAll('svg[role="img"] > desc')].map((d) => d.textContent);
  const layout = (trim: string, pageCount: number, paper: 'black-white' | 'black-cream') =>
    coverSize({ trim: getTrim(trim), pageCount, paper });

  it('restores the settings from the URL and shows the cover size', () => {
    expect(select('Trim size').value).toBe('8.5x11');
    expect(pagesInput().value).toBe('100');
    expect(select('Ink and paper').value).toBe('black-cream');
    expect(document.body.textContent).toContain('17.5\u00A0× 11.25\u00A0in');
    expect(document.body.textContent).toContain('5250\u00A0× 3375\u00A0px');
  });

  it('draws both diagram variants from the same layout', () => {
    const svgs = document.querySelectorAll('svg[role="img"]');
    expect(svgs).toHaveLength(2);
    expect(descriptions()).toEqual(Array(2).fill(coverDiagramDescription(layout('8.5x11', 100, 'black-cream'), 'in')));
  });

  it('redraws the diagram when the trim, page count or paper changes, and writes the URL', () => {
    fireEvent.change(select('Trim size'), { target: { value: '6x9' } });
    expect(descriptions()[0]).toBe(coverDiagramDescription(layout('6x9', 100, 'black-cream'), 'in'));
    fireEvent.input(pagesInput(), { target: { value: '120' } });
    expect(descriptions()[0]).toBe(coverDiagramDescription(layout('6x9', 120, 'black-cream'), 'in'));
    fireEvent.change(select('Ink and paper'), { target: { value: 'black-white' } });
    expect(descriptions()[0]).toBe(coverDiagramDescription(layout('6x9', 120, 'black-white'), 'in'));
    expect(document.body.textContent).toContain('12.5202\u00A0× 9.25\u00A0in');
    expect(window.location.search).toBe('?trim=6x9&pages=120&paper=white');
  });

  it('shows a range error once typing pauses, keeping the last result until then', () => {
    fireEvent.input(pagesInput(), { target: { value: '2000' } });
    expect(document.body.textContent).toContain('12.5202\u00A0× 9.25\u00A0in');
    act(() => void vi.advanceTimersByTime(1000));
    expect(pagesInput().getAttribute('aria-invalid')).toBe('true');
    expect(document.body.textContent).toContain('No cover size yet');
    expect(document.querySelectorAll('svg[role="img"]')).toHaveLength(0);
  });
});
