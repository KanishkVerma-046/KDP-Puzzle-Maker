// @vitest-environment happy-dom
import { act, fireEvent, render, screen } from '@testing-library/preact';
import { describe, expect, it, vi } from 'vitest';
import RoyaltyResult from './RoyaltyResult';
import RoyaltySettings from './RoyaltySettings';

// The islands share module state, so this file walks through one visit in order.
describe('royalty calculator islands', () => {
  window.history.replaceState(null, '', '/kdp-royalty-calculator?market=us&pages=120&paper=white&trim=8.5x11&price=9.99');
  vi.useFakeTimers();
  render(
    <>
      <RoyaltySettings />
      <RoyaltyResult />
    </>,
  );
  const price = () => screen.getByLabelText('List price') as HTMLInputElement;
  const shows = (text: string) => expect(document.body.textContent!.replaceAll('\u00A0', ' ')).toContain(text);
  const settle = () => act(() => void vi.advanceTimersByTime(1000));

  it('shows the royalty for the settings in the URL', () => {
    shows('2.95 USD');
    shows('3.04 USD');
  });

  it('keeps the last royalty while a price is typed, then says what is wrong', () => {
    fireEvent.input(price(), { target: { value: '1' } });
    shows('2.95 USD');
    expect(price().getAttribute('aria-invalid')).toBeNull();
    settle();
    shows('KDP takes no less than 6.08 USD');
    expect(price().getAttribute('aria-invalid')).toBe('true');
  });

  it('writes the settings to the URL and follows a change of marketplace', () => {
    fireEvent.change(screen.getByLabelText('Marketplace'), { target: { value: 'de' } });
    fireEvent.input(price(), { target: { value: '8.5' } });
    settle();
    fireEvent.change(screen.getByLabelText('Marketplace'), { target: { value: 'fr' } });
    expect(price().value).toBe('8.5');
    fireEvent.change(screen.getByLabelText('Marketplace'), { target: { value: 'jp' } });
    expect(price().value).toBe('1000');
    shows('34 JPY');
    expect(window.location.search).toBe('?market=jp&pages=120&paper=white&trim=8.5x11&price=1000');
  });

  it('says why an ink is unavailable', () => {
    fireEvent.change(screen.getByLabelText('Marketplace'), { target: { value: 'au' } });
    fireEvent.change(screen.getByLabelText('Ink and paper'), { target: { value: 'standard-color' } });
    shows('KDP doesn’t print standard colour ink on Amazon.com.au');
  });
});
