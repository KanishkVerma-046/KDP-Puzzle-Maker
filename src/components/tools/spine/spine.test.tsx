// @vitest-environment happy-dom
import { act, fireEvent, render, screen } from '@testing-library/preact';
import { describe, expect, it, vi } from 'vitest';
import { getTrim, pageLimitsFor, spineWidth } from '@lib/kdp';
import { formatWidth } from '@lib/tools/spine';
import SpineResult from './SpineResult';
import SpineSettings from './SpineSettings';

// The islands share module state, so this file walks through one visit in order.
describe('spine calculator islands', () => {
  window.history.replaceState(null, '', '/kdp-spine-calculator?pages=300&paper=cream&trim=8.5x11');
  vi.useFakeTimers();
  render(
    <>
      <SpineSettings />
      <SpineResult />
    </>,
  );
  const pagesInput = () => screen.getByLabelText('Page count') as HTMLInputElement;

  it('restores the settings from the URL', () => {
    expect(pagesInput().value).toBe('300');
    expect((screen.getByLabelText('Ink and paper') as HTMLSelectElement).value).toBe('black-cream');
    expect(document.body.textContent).toContain(formatWidth(spineWidth(300, 'black-cream'), 'in'));
  });

  it('updates the result and the URL as the page count changes', () => {
    fireEvent.input(pagesInput(), { target: { value: '200' } });
    expect(document.body.textContent).toContain(formatWidth(spineWidth(200, 'black-cream'), 'in'));
    expect(window.location.search).toBe('?pages=200&paper=cream&trim=8.5x11');
  });

  it('shows a range error only once typing pauses', () => {
    fireEvent.input(pagesInput(), { target: { value: '10' } });
    expect(pagesInput().getAttribute('aria-invalid')).toBeNull();
    act(() => void vi.advanceTimersByTime(1000));
    expect(pagesInput().getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById('spine-pages-error')?.textContent).toContain(
      `KDP needs at least ${pageLimitsFor(getTrim('8.5x11'), 'black-cream')!.min}\u00A0pages`,
    );
    expect(document.body.textContent).toContain('No spine width yet');
  });
});
