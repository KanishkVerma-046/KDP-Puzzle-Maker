// @vitest-environment happy-dom
import { act, render } from '@testing-library/preact';
import { describe, expect, it, vi } from 'vitest';

const { default: Settings } = await import('./WordSearchSettings');
const { output, setShape, setWordsText, start } = await import('./state');

const LONG = ['Butterfly', 'Crocodile', 'Porcupine', 'Alligator', 'Chameleon', 'Armadillo', 'Partridge', 'Barracuda', 'Jellyfish', 'Salamander', 'Rhinoceros', 'Chimpanzee'];

describe('your own words that find no room in a shape', () => {
  it('are refused at the word list, and nothing is offered to download', async () => {
    render(<Settings themeList={[]} defaultWords={['Tiger', 'Zebra']} />);
    act(() => (start('settings'), start('actions'), start('preview')));
    act(() => {
      setWordsText(LONG.join('\n'));
      setShape('star');
    });
    const error = () => document.getElementById('wordsearch-words-error')?.textContent ?? '';
    await vi.waitFor(() => expect(error()).toMatch(/words don’t fit a 15 × 15 star grid/), { timeout: 10_000 });
    expect(error()).toContain('Try a larger grid');
    expect(error()).toMatch(/Chimpanzee|Rhinoceros|Salamander|Jellyfish|Barracuda/);
    expect(output.value.kind).not.toBe('ready');
  });
});
