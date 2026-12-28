import { describe, expect, it } from 'vitest';
import { PAPERBACK_TRIMS } from '@lib/kdp';
import { layoutBook } from './layout';
import { bookLimits } from './limits';
import { defaultBookSpec, defaultSection, type BookSpec, type MazeSectionSpec } from './spec';

const book = (patch: Partial<MazeSectionSpec>, extra: Partial<BookSpec> = {}): BookSpec => ({
  ...defaultBookSpec(),
  sections: [{ ...defaultSection('maze', 's1'), count: 100, perPage: 4, audience: 'adults', difficulty: 'medium', endpoints: 'corners', algorithm: 'wilson', size: { cols: 8, rows: 8 }, ...patch }],
  ...extra,
});
const errors = (spec: BookSpec) => layoutBook(spec).issues.filter((i) => i.severity === 'error');

describe('a maze section’s room', () => {
  // "Puzzle 1" is set larger than "Puzzle 100", so the first puzzle has the least room.
  it('is what the first puzzle has, in the limits and in the refusal', () => {
    const spec = book({ cellStyle: 'hex' }, { trim: '6.14x9.21', largePrint: true });
    const [issue] = errors(spec);
    expect(issue!.message).toMatch(/holds at most 8 × 7 hexagons at 4 per page/);
    const { maxMaze } = bookLimits(layoutBook(spec)).sections[0]!;
    expect(maxMaze).toEqual({ cols: 8, rows: 7 });
    expect(errors(book({ cellStyle: 'hex', size: maxMaze! }, { trim: '6.14x9.21', largePrint: true }))).toEqual([]);
  });

  it('never leaves a message saying null or undefined', () => {
    let refused = 0;
    for (const { id: trim } of PAPERBACK_TRIMS.trims) {
      for (const cellStyle of [undefined, 'hex', 'circle'] as const) {
        for (const perPage of [2, 4] as const) {
          const patch = { perPage, ...(cellStyle && { cellStyle, rings: 6 }) };
          const spec = book(patch, { trim, largePrint: true });
          const max = bookLimits(layoutBook(spec)).sections[0]!.maxMaze;
          /** A circle's size is its rings; the squares' size waits as it was. */
          const sized = (size: { cols: number; rows: number }) => book({ ...patch, ...(cellStyle === 'circle' ? { rings: size.rows } : { size }) }, { trim, largePrint: true });
          for (const size of [{ cols: 8, rows: 8 }, ...(max ? [max] : [])]) {
            for (const { message } of layoutBook(sized(size)).issues) {
              refused++;
              expect(message, `${trim} ${cellStyle} ${perPage}`).not.toMatch(/\b(null|undefined|NaN)\b/);
            }
          }
          if (max) expect(errors(sized(max))).toEqual([]);
        }
      }
    }
    expect(refused).toBeGreaterThan(0);
  });
});
