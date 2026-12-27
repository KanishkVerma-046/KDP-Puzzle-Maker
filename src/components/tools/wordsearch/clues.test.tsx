// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { cluesError, output, setClueMode, setClues, settings, wordsText } from './state';

describe('clue mode in the maker state', () => {
  it('starts with a line for each word, blocks until each has a clue, and is off again cleanly', () => {
    settings.value = { ...settings.value, theme: null, size: 12 };
    wordsText.value = 'Tiger\nZebra';
    setClueMode(true);
    expect(settings.value.clues).toBe('Tiger: \nZebra: ');
    expect(cluesError.value).toBe('Add a clue for “Tiger” and “Zebra”.');
    setClues('Tiger: Stripes\nZebra: More stripes');
    expect(cluesError.value).toBeNull();
    setClueMode(false);
    expect('clues' in settings.value).toBe(false);
    setClueMode(true);
    expect(settings.value.clues).toBe('Tiger: Stripes\nZebra: More stripes');
    expect(output.value.kind).not.toBe('ready');
  });
});
