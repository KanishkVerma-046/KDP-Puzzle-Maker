// @vitest-environment happy-dom
import { act, fireEvent, render, screen } from '@testing-library/preact';
import { describe, expect, it, vi } from 'vitest';
import { calculateMargins, MARGIN_DEFAULTS, type MarginSettings } from '@lib/tools/margins';
import { spreadDiagramDescription } from '@lib/tools/spread-diagram';
import MarginCalculator from './MarginCalculator';

function description(overrides: Partial<MarginSettings>) {
  const outcome = calculateMargins({ ...MARGIN_DEFAULTS, ...overrides });
  if (!outcome.ok) throw new Error(outcome.message);
  return spreadDiagramDescription(outcome.result, overrides.units ?? 'in');
}

// The island keeps module state, so this file walks through one visit in order.
describe('margin calculator island', () => {
  window.history.replaceState(null, '', '/kdp-trim-sizes?ref=nav&margin-trim=8.5x11&margin-pages=200#margins');
  vi.useFakeTimers();
  render(<MarginCalculator />);
  const select = () => screen.getByLabelText('Trim size') as HTMLSelectElement;
  const pagesInput = () => screen.getByLabelText('Page count') as HTMLInputElement;
  const descriptions = () => [...document.querySelectorAll('svg[role="img"] > desc')].map((d) => d.textContent);
  const text = () => document.body.textContent ?? '';

  it('restores its prefixed settings from the URL', () => {
    expect(select().value).toBe('8.5x11');
    expect(pagesInput().value).toBe('200');
    expect(text()).toContain('Margins for 8.5\u00A0× 11\u00A0in, 200\u00A0pages');
    expect(descriptions()).toEqual(Array(2).fill(description({ trim: '8.5x11', pages: '200' })));
  });

  it('updates live and writes its parameters, keeping the rest of the URL', () => {
    fireEvent.click(screen.getByLabelText('KDP minimum'));
    fireEvent.click(screen.getByLabelText('Bleed'));
    expect(descriptions()[0]).toBe(description({ trim: '8.5x11', pages: '200', bleed: true, profile: 'minimum' }));
    expect(text()).toContain('8.625\u00A0× 11.25\u00A0in: the trim plus 0.125\u00A0in of bleed');
    expect(window.location.search).toBe(
      '?ref=nav&margin-trim=8.5x11&margin-pages=200&margin-bleed=on&margin-profile=minimum',
    );
    expect(window.location.hash).toBe('#margins');
  });

  it('shows the next gutter step and the live area for each page side', () => {
    fireEvent.input(pagesInput(), { target: { value: '300' } });
    expect(text()).toContain('At 301\u00A0pages KDP’s minimum gutter becomes 0.625\u00A0in (recommended: 0.75\u00A0in).');
    // Minimum with bleed: gutter 0.5\u00A0in, outside 0.375\u00A0in.
    expect(text()).toContain('The gutter is on the left: the live area starts 0.5\u00A0in from the left edge.');
    expect(text()).toContain('The gutter is on the right: the live area starts 0.375\u00A0in from the left edge.');
  });

  it('shows a range error once typing pauses, keeping the last result until then', () => {
    fireEvent.input(pagesInput(), { target: { value: '700' } });
    expect(text()).toContain('Margins for 8.5\u00A0× 11\u00A0in, 300\u00A0pages');
    act(() => void vi.advanceTimersByTime(1000));
    expect(pagesInput().getAttribute('aria-invalid')).toBe('true');
    expect(text()).toContain('KDP prints at most 600\u00A0pages at 8.5\u00A0× 11\u00A0in');
    expect(document.querySelectorAll('svg[role="img"]')).toHaveLength(0);
  });
});
