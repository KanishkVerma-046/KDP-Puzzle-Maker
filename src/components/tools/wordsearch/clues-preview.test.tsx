// @vitest-environment happy-dom
import { act, cleanup, render } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import { generateWordSearch } from '@lib/puzzles';
import { cluesError, settings, wordsText } from './state';
import WordSearchPreview from './WordSearchPreview';

afterEach(cleanup);

describe('the preview of clues that don’t fit', () => {
  it('says what the clue field says, in the same words', async () => {
    const words = ['Tiger', 'Zebra', 'Camel', 'Otter', 'Panda'];
    const sample = generateWordSearch({ words, size: 12, directions: ['E', 'S'], seed: 5 });
    wordsText.value = words.join('\n');
    settings.value = { ...settings.value, theme: null, size: 12, largePrint: true, pageSize: '5x8', clues: words.map((w) => `${w}: ${'many words of clue '.repeat(7)}`).join('\n') };
    render(<WordSearchPreview sample={sample} defaultWords={words} />);
    await act(async () => {});
    expect(cluesError.value).toContain('larger page');
    expect(document.body.textContent).toContain(cluesError.value!);
    expect(document.body.textContent).not.toContain('trim size');
  });
});
