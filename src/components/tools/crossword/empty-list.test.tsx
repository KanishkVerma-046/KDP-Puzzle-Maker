// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { init, listText, output, setListText, start } from './state';

// Every island calls init on each render: it must not refill a box the visitor emptied.
describe('an emptied list', () => {
  it('stays empty, and nothing is downloadable', () => {
    init({});
    start('settings');
    start('actions');
    start('preview');
    setListText('');
    init({});
    expect(listText.value).toBe('');
    expect(output.value.kind).not.toBe('ready');
  });
});
