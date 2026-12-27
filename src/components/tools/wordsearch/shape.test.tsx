// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { output, setShape, settings, shapeError, wordsText } from './state';

describe('grid shape in the maker state', () => {
  it('is added and removed without touching the grid size, and says when the size is too small', () => {
    settings.value = { ...settings.value, theme: null, size: 10 };
    wordsText.value = 'Tiger\nZebra';
    setShape('star');
    expect(settings.value.shape).toBe('star');
    expect(settings.value.size).toBe(10);
    expect(shapeError.value).toMatch(/at least 13 × 13/);
    expect(output.value.kind).not.toBe('ready');
    setShape('');
    expect('shape' in settings.value).toBe(false);
    expect(shapeError.value).toBeNull();
  });
});
