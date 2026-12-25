// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { LINK_TITLE_GLOBAL } from '@config/link-title';
import { linkSearch } from './link-search';

afterEach(() => {
  delete (window as unknown as Record<string, unknown>)[LINK_TITLE_GLOBAL];
  window.history.replaceState(null, '', '/');
});

describe('linkSearch', () => {
  it('is the address’s query, with the title the head script took out of it', () => {
    window.history.replaceState(null, '', '/maze-generator?seed=7');
    expect(linkSearch()).toBe('?seed=7');
    (window as unknown as Record<string, unknown>)[LINK_TITLE_GLOBAL] = 'Class 4B';
    expect(new URLSearchParams(linkSearch()).get('title')).toBe('Class 4B');
    expect(new URLSearchParams(linkSearch()).get('seed')).toBe('7');
    expect(window.location.search).toBe('?seed=7');
  });
});
