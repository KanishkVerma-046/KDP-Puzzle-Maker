// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { commitTitle, settings, titleDraft, typeTitle } from './state';

// Every change of settings redraws up to 100 preview pages, so typing waits for a pause.
describe('typing a title', () => {
  afterEach(() => vi.useRealTimers());

  it('shows each keystroke at once and redraws after a pause', () => {
    vi.useFakeTimers();
    typeTitle('Su');
    typeTitle('Sum');
    expect(titleDraft.value).toBe('Sum');
    expect(settings.value.title).toBe('Number fill-in');
    vi.advanceTimersByTime(300);
    expect(settings.value.title).toBe('Sum');
    expect(titleDraft.value).toBeNull();
  });

  it('takes the title at once when the box is left, as before Download', () => {
    typeTitle('Summer');
    commitTitle();
    expect(settings.value.title).toBe('Summer');
    expect(titleDraft.value).toBeNull();
  });
});
