// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { init, setWordsText, start, wordsText } from './state';

// Every island calls init on each render: it must not refill a box the visitor (or the link) emptied.
describe('an emptied word box', () => {
  it('stays empty', () => {
    const props = { defaultWords: ['Cat', 'Dog', 'Owl'] };
    history.replaceState(null, '', '/word-scramble-maker?theme=');
    init(props);
    start('settings');
    start('actions');
    start('preview');
    init(props);
    expect(wordsText.value).toBe('');
    setWordsText('apple');
    setWordsText('');
    init(props);
    expect(wordsText.value).toBe('');
  });
});
