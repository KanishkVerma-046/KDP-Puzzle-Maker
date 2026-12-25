import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { LINK_TITLE_GLOBAL, linkTitleScript } from './link-title';

/** Runs the head script on a page at `search`; returns the address it leaves and the title it kept. */
function open(search: string, hash = '') {
  let address: string | null = null;
  const page: Record<string, unknown> = {
    URLSearchParams,
    location: { pathname: '/maze-generator', search, hash },
    history: { state: { a: 1 }, replaceState: (state: unknown, _: string, url: string) => ((address = url), expect(state).toEqual({ a: 1 })) },
  };
  page.window = page;
  runInNewContext(linkTitleScript, page);
  return { address, title: page[LINK_TITLE_GLOBAL] };
}

describe('a title in a link', () => {
  it('is kept in memory and taken out of the address, leaving the rest', () => {
    expect(open('?title=Class+4B+%26+co&seed=7&level=hard', '#how-to')).toEqual({
      address: '/maze-generator?seed=7&level=hard#how-to',
      title: 'Class 4B & co',
    });
    expect(open('?title=')).toEqual({ address: '/maze-generator', title: '' });
    expect(open('?%74itle=Ann&title=Bo')).toEqual({ address: '/maze-generator', title: 'Ann' });
  });

  it('leaves any other address alone', () => {
    expect(open('?seed=7')).toEqual({ address: null, title: undefined });
    expect(open('')).toEqual({ address: null, title: undefined });
  });
});
