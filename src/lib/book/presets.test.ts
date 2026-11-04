import { describe, expect, it } from 'vitest';
import { loadWordLists } from '@lib/wordlists/catalog';
import { bookThemeIds } from './export';
import { layoutBook } from './layout';
import { BOOK_PRESET_IDS, bookPreset, isBookPresetId, presetFromSearch } from './presets';
import { serializeSpec } from './spec';

const wordLists = Object.fromEntries(loadWordLists().map((l) => [l.id, { title: l.title, words: l.words }]));

describe('book presets', () => {
  it.each(BOOK_PRESET_IDS)('%s lays out with no blocking issues, from lists that exist', (id) => {
    const preset = bookPreset(id)!;
    expect(preset.id).toBe(id);
    for (const theme of bookThemeIds(preset.spec)) expect(wordLists[theme], theme).toBeDefined();
    const layout = layoutBook(preset.spec, { wordLists });
    expect(layout.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(layout.pageCount % 2).toBe(0);
    expect(layout.pageCount).toBeGreaterThan(preset.spec.sections[0]!.count);
  });

  it('round-trips as a settings file and hands out a fresh copy each time', () => {
    const a = bookPreset('christmas')!;
    a.spec.sections[0]!.count = 1;
    expect(bookPreset('christmas')!.spec.sections[0]!.count).toBe(60);
    expect(JSON.parse(serializeSpec(bookPreset('thanksgiving')!.spec))).toEqual(JSON.parse(serializeSpec(bookPreset('thanksgiving')!.spec)));
  });

  it('accepts only known ids', () => {
    expect(isBookPresetId('christmas')).toBe(true);
    for (const id of ['Christmas', 'easter', '', null, '__proto__', 'toString']) {
      expect(isBookPresetId(id), String(id)).toBe(false);
      expect(bookPreset(id)).toBeNull();
    }
    expect(presetFromSearch('?preset=thanksgiving')).toBe('thanksgiving');
    expect(presetFromSearch('?preset=halloween')).toBeNull();
    expect(presetFromSearch('')).toBeNull();
  });
});
