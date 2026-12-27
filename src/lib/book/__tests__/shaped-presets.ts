import { describe, expect, it } from 'vitest';
import type { ShapeId } from '@lib/puzzles/wordsearch/shapes';
import { loadWordLists } from '@lib/wordlists/catalog';
import { autoFit } from '@lib/tools/builder';
import { exportBookBytes } from '@lib/workers/book-export';
import { localFonts } from '@lib/workers/__tests__/fake-pdf-worker';
import { layoutBook } from '../layout';
import { bookLimits } from '../limits';
import { BOOK_PRESET_IDS, bookPreset } from '../presets';
import type { BookSpec } from '../spec';

/*
 * Every word search preset exports in one shape (R18), normal and large print: as the builder
 * would set it, auto-fit included, through the export the PDF worker runs. One test file per
 * shape, so they run side by side.
 */

const wordLists = Object.fromEntries(loadWordLists().map((l) => [l.id, { title: l.title, words: l.words }]));
const context = { wordLists };
const presets = BOOK_PRESET_IDS.map((id) => bookPreset(id)!).filter((p) => p.spec.sections.some((s) => s.type === 'wordsearch'));

function shaped(spec: BookSpec, shape: ShapeId, largePrint: boolean): BookSpec {
  let next: BookSpec = { ...spec, largePrint, sections: spec.sections.map((s) => (s.type === 'wordsearch' ? { ...s, shape } : s)) };
  for (let pass = 0; pass < 3; pass++) {
    const fitted = autoFit(next, bookLimits(layoutBook(next, context), context));
    if (fitted.changes.length === 0) break;
    next = fitted.spec;
  }
  return next;
}

export function exportsEveryPreset(shape: ShapeId): void {
  describe(`every word search preset in the ${shape} shape`, () => {
    it('covers the presets that hold word searches', () => expect(presets.length).toBeGreaterThanOrEqual(6));

    const cases = presets.flatMap((p) => [false, true].map((largePrint) => [p.id, largePrint, p.spec] as const));
    it.each(cases)('%s, large print %s, exports', { timeout: 240_000 }, async (_id, largePrint, spec) => {
      const result = await exportBookBytes({ spec: shaped(spec, shape, largePrint), wordLists, creationDate: '2026-10-29T00:00:00.000Z' }, { loadFonts: localFonts });
      expect(result.bytes.length).toBeGreaterThan(1000);
    });
  });
}
