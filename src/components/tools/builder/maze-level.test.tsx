// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import { layoutBook } from '@lib/book/layout';
import { bookLimits } from '@lib/book/limits';
import { defaultBookSpec, defaultSection, type MazeSectionSpec } from '@lib/book/spec';
import { SectionCard } from './SectionCard';
import { state } from './state';

const section = () => state.spec.value.sections[0] as MazeSectionSpec;
/** A kids' maze section, shown with the limits the builder would give its card. */
function card(patch: Partial<MazeSectionSpec>) {
  state.spec.value = { ...defaultBookSpec(), sections: [{ ...defaultSection('maze', 's1'), count: 40, perPage: 1, audience: 'kids', size: { cols: 8, rows: 10 }, ...patch }] };
  render(<SectionCard section={section()} index={0} count={1} limits={bookLimits(layoutBook(state.spec.value)).sections[0]} />);
}
const choose = (name: string) => act(() => void fireEvent.click(screen.getByRole('radio', { name })));

afterEach(cleanup);

describe('leaving circular cells and coming back', () => {
  it('keeps the rings chosen while the level is the same', () => {
    card({ cellStyle: 'circle', rings: 7 });
    state.setCellStyle('s1', '');
    state.setCellStyle('s1', 'circle');
    expect(section().rings).toBe(7);
    state.setCellStyle('s1', 'hex');
    state.updateSection('s1', { difficulty: 'medium' });
    state.setCellStyle('s1', 'circle');
    expect(section().rings).toBe(6);
  });
});

describe('changing who a maze section is for', () => {
  it('caps the new level at the new audience’s room, not the one being left', async () => {
    for (const perPage of [1, 2] as const) {
      card({ cellStyle: 'circle', rings: perPage === 1 ? 5 : 4, perPage });
      await choose('Adults');
      expect(section().rings, `${perPage} a page`).toBe(10);
      cleanup();
    }
  });

  it('does the same for squares and hexagons', async () => {
    for (const cellStyle of [undefined, 'hex'] as const) {
      card({ perPage: 4, size: { cols: 5, rows: 5 }, ...(cellStyle && { cellStyle }) });
      await choose('Adults');
      // Adults' easy is the middle of 8 to 15 by 10 to 20; four hexagon mazes a page hold 14 rows.
      expect(section().size, cellStyle ?? 'squares').toEqual({ cols: 12, rows: cellStyle ? 14 : 15 });
      cleanup();
    }
  });
});
