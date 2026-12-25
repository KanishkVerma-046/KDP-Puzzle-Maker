import { describe, expect, it } from 'vitest';
import { contentBox, getTrim, INTERIOR, pageRangeFor, PAPERBACK_TRIMS } from '@lib/kdp';
import { fontMetrics, LARGE_PRINT_MIN_FONT_PT, measureText, pageBody, type Box } from '@lib/pdf/fit';
import { loadWordLists } from '@lib/wordlists/catalog';
import { HOW_TO_PLAY, HOW_TO_PLAY_REVIEWED, howToPlayCopy } from './examples';
import {
  copyrightCreditText,
  FRONT_MATTER_STYLES,
  layoutBelongsToPage,
  layoutCopyrightPage,
  layoutHowToPlayPage,
  layoutNotesPage,
  layoutTitlePage,
  unsupportedCharacter,
  type PageDrawing,
  type PageDrawingResult,
} from './front-matter';
import { layoutBook } from './layout';
import { defaultBookSpec, defaultSection, type BookSpec } from './spec';

const wordLists = Object.fromEntries(loadWordLists().map((list) => [list.id, list]));
const COMMON_TRIMS = ['8.5x11', '8x10', '6x9', '5x8'];

/** A right-hand page's body on a trim, with page numbers on. */
function body(trimId: string, largePrint = false): Box {
  const trim = getTrim(trimId);
  const { x, y, width, height } = contentBox({ trim, pageCount: pageRangeFor(trim).min, pageNumber: 1, bleed: false });
  return pageBody({ x, y, width, height }, largePrint);
}

function ok(result: PageDrawingResult): PageDrawing {
  if (!result.ok) throw new Error(result.error);
  return result;
}

/** Every text item and line inside the box, at its minimum size. */
function expectInside(drawing: PageDrawing, box: Box, largePrint = false) {
  for (const t of drawing.texts) {
    const m = fontMetrics(t.font);
    const left = t.x;
    const right = t.x + measureText(m, t.text, t.size);
    expect(left, t.text).toBeGreaterThanOrEqual(box.x - 1e-6);
    expect(right, t.text).toBeLessThanOrEqual(box.x + box.width + 1e-6);
    expect(t.baseline + m.descent * t.size, t.text).toBeGreaterThanOrEqual(box.y - 1e-6);
    expect(t.baseline + m.ascent * t.size, t.text).toBeLessThanOrEqual(box.y + box.height + 1e-6);
    expect(t.size).toBeGreaterThanOrEqual(largePrint && t.role !== 'credit' ? LARGE_PRINT_MIN_FONT_PT : INTERIOR.minFontSizePt);
  }
  for (const r of drawing.rules) {
    expect(r.width).toBeGreaterThanOrEqual(INTERIOR.minLineWidthPt);
    for (const p of [r.from, r.to]) {
      expect(p.x - r.width / 2).toBeGreaterThanOrEqual(box.x - 1e-6);
      expect(p.x + r.width / 2).toBeLessThanOrEqual(box.x + box.width + 1e-6);
      expect(p.y - r.width / 2).toBeGreaterThanOrEqual(box.y - 1e-6);
    }
  }
}

describe('title page', () => {
  const box = body('6x9');

  it('centres the title, subtitle and author at their full sizes when they fit', () => {
    const page = ok(layoutTitlePage({ title: 'Puzzles', subtitle: 'For everyone', author: 'A. Writer', largePrint: false }, box, 'at 6 × 9 in'));
    const st = FRONT_MATTER_STYLES.standard;
    expect(page.texts.map((t) => [t.text, t.size])).toEqual([
      ['Puzzles', st.title.size],
      ['For everyone', st.subtitle.size],
      ['A. Writer', st.author.size],
    ]);
    for (const t of page.texts) {
      const width = measureText(fontMetrics(t.font), t.text, t.size);
      expect(t.x + width / 2).toBeCloseTo(box.x + box.width / 2, 6);
    }
    expectInside(page, box);
  });

  it('wraps a long title and shrinks it, keeping to its lines', () => {
    const title = 'The Very Big Book of Word Search Sudoku and Maze Puzzles for Long Rainy Afternoons at Home';
    const page = ok(layoutTitlePage({ title, subtitle: '', author: '', largePrint: false }, box, 'at 6 × 9 in'));
    expect(page.texts.length).toBeGreaterThan(1);
    expect(page.texts.length).toBeLessThanOrEqual(FRONT_MATTER_STYLES.standard.title.maxLines);
    expect(page.texts.map((t) => t.text).join(' ')).toBe(title);
    expect(page.texts[0]!.size).toBeLessThan(FRONT_MATTER_STYLES.standard.title.size);
    expectInside(page, box);
  });

  it('reports a title that can’t fit instead of overflowing', () => {
    const word = 'Supercalifragilisticexpialidocious'.repeat(2);
    const result = layoutTitlePage({ title: word, subtitle: '', author: '', largePrint: false }, body('5x8'), 'in a 5 × 8 in book');
    expect(result).toEqual({ ok: false, path: 'title', error: 'The title doesn’t fit on the title page in a 5 × 8 in book, even at 20 pt on 5 lines. Shorten it.' });
  });

  it('fits the longest title, subtitle and author the spec allows on every common trim, in both print sizes', () => {
    const long = (n: number) => 'Puzzle words '.repeat(Math.ceil(n / 13)).slice(0, n).trim();
    for (const trim of COMMON_TRIMS) {
      for (const largePrint of [false, true]) {
        const result = layoutTitlePage({ title: long(100), subtitle: long(150), author: long(100), largePrint }, body(trim, largePrint), `at ${trim}`);
        // Large print on the smaller trims may refuse the very longest text, never overflow it.
        if (result.ok) expectInside(result, body(trim, largePrint), largePrint);
        else expect(result.path).toMatch(/^(title|subtitle|author)$/);
        if (!largePrint || trim === '8.5x11') expect(result.ok, `${trim}${largePrint ? ' large print' : ''}`).toBe(true);
      }
    }
  });
});

describe('copyright page', () => {
  const box = body('6x9');
  const spec = { ...defaultBookSpec(), title: 'Puzzles', author: 'A. Writer' };

  it('fills the placeholders, sets small type flush left at the foot of the page', () => {
    const page = ok(layoutCopyrightPage(spec, box, 2027, 'at 6 × 9 in'));
    expect(page.texts.map((t) => t.text)).toEqual(['Copyright © 2027 A. Writer. All rights reserved.']);
    const t = page.texts[0]!;
    expect(t.x).toBe(box.x);
    expect(t.size).toBe(FRONT_MATTER_STYLES.standard.small.size);
    expect(t.baseline + fontMetrics(t.font).descent * t.size).toBeCloseTo(box.y, 6);
  });

  it('adds the credit line only when asked, after the copyright text', () => {
    const page = ok(layoutCopyrightPage({ ...spec, copyrightCredit: true }, box, 2026, 'at 6 × 9 in'));
    expect(page.texts.map((t) => [t.text, t.role])).toEqual([
      ['Copyright © 2026 A. Writer. All rights reserved.', undefined],
      [copyrightCreditText(), 'credit'],
    ]);
    expect(copyrightCreditText()).toMatch(/^Puzzles created with .+ \(.+\)$/);
  });

  it('keeps paragraphs, wraps long ones and leaves no stray space for an empty author', () => {
    const text = '{title}\nCopyright © {year} {author}. All rights reserved. No part of this book may be copied without permission, except for brief quotations in reviews.';
    const page = ok(layoutCopyrightPage({ ...spec, author: '', copyrightText: text }, box, 2026, 'at 6 × 9 in'));
    expect(page.texts[0]!.text).toBe('Puzzles');
    expect(page.texts[1]!.text.startsWith('Copyright © 2026. All rights reserved.')).toBe(true);
    expect(page.texts.length).toBeGreaterThanOrEqual(3);
    expectInside(page, box);
  });

  it('reports text too long for its page', () => {
    const short = { ...body('5x8', true), height: 100 };
    const result = layoutCopyrightPage({ ...spec, largePrint: true, copyrightText: 'All rights reserved. '.repeat(28) }, short, 2026, 'in a large-print 5 × 8 in book');
    expect(result).toMatchObject({ ok: false, path: 'copyrightText' });
  });
});

describe('belongs-to, how-to-play and notes pages', () => {
  it('promises solutions at the back only when the book has them', () => {
    expect(howToPlayCopy('wordsearch', [9], false).caption).toBe('FOX runs diagonally from the top corner.');
    expect(howToPlayCopy('maze', [9], false).caption).toBe('The grey line shows the way through.');
    expect(howToPlayCopy('wordsearch').caption).toBe('FOX runs diagonally from the top corner. The solutions at the back mark each word like this.');
    expect(howToPlayCopy('maze').caption).toBe('The grey line shows the way through. The solutions at the back show each maze’s path like this.');
    for (const type of ['wordsearch', 'sudoku', 'maze'] as const) {
      const { paragraphs, caption } = howToPlayCopy(type, [9], false);
      expect([...paragraphs, caption].join(' '), type).not.toContain('at the back');
    }
  });

  it('lays a book without solutions out with no promise of them on any page', () => {
    for (const include of [true, false]) {
      const spec: BookSpec = { ...defaultBookSpec(), sections: [defaultSection('wordsearch'), { ...defaultSection('maze'), id: 's2' }], solutions: { include, perPage: 4 } };
      const layout = layoutBook(spec, { wordLists, year: 2026 });
      const words = layout.pages
        .filter((p) => p.kind === 'how-to-play')
        .flatMap((p) => ok(layoutHowToPlayPage(p.type!, p.body, { largePrint: false, answerStyle: 'line', solutions: include }, 'here')).texts.map((t) => t.text))
        .join(' ');
      expect(words.includes('at the back'), String(include)).toBe(include);
    }
  });

  it('draws a heading and a writing line of at least 0.75 pt', () => {
    for (const largePrint of [false, true]) {
      const box = body('5x8', largePrint);
      const page = ok(layoutBelongsToPage(box, largePrint, 'at 5 × 8 in'));
      expect(page.texts.map((t) => t.text)).toEqual(['This book belongs to']);
      expect(page.rules).toHaveLength(1);
      expectInside(page, box, largePrint);
    }
  });

  it('fits every how-to-play page on the common trims, with its example (large print: on the two larger trims)', () => {
    for (const trim of COMMON_TRIMS) {
      for (const largePrint of [false, true]) {
        for (const type of ['wordsearch', 'sudoku', 'maze'] as const) {
          const box = body(trim, largePrint);
          const page = ok(layoutHowToPlayPage(type, box, { largePrint, answerStyle: 'line' }, `at ${trim}`));
          const where = `${type} at ${trim}${largePrint ? ' in large print' : ''}`;
          if (!largePrint || trim === '8.5x11' || trim === '8x10') expect(page.figure?.type, where).toBe(type);
          expect(page.texts[0]!.text, where).toBe(HOW_TO_PLAY[type].heading);
          const { paragraphs, caption } = HOW_TO_PLAY[type];
          expect(page.texts.map((t) => t.text).join(' '), where).toContain([...paragraphs, ...(page.figure ? [caption] : [])].join(' '));
          expectInside(page, box, largePrint);
        }
      }
    }
  });

  it('fits the how-to-play text on every KDP trim, dropping the example where there’s no room', () => {
    for (const { id } of PAPERBACK_TRIMS.trims) {
      for (const largePrint of [false, true]) {
        for (const type of ['wordsearch', 'sudoku', 'maze'] as const) {
          const box = body(id, largePrint);
          const page = ok(layoutHowToPlayPage(type, box, { largePrint, answerStyle: 'capsule' }, `at ${id}`));
          expectInside(page, box, largePrint);
        }
      }
    }
  });

  it('keeps the copy unreviewed until the owner edits it, and printable in the PDF fonts', () => {
    expect(HOW_TO_PLAY_REVIEWED).toBe(false);
    for (const { heading, paragraphs, caption } of Object.values(HOW_TO_PLAY)) {
      for (const text of [heading, ...paragraphs, caption]) expect(unsupportedCharacter(text), text).toBeNull();
    }
  });

  it('rules notes pages from under the heading to the foot of the box', () => {
    for (const largePrint of [false, true]) {
      const box = body('6x9', largePrint);
      const page = layoutNotesPage(box, largePrint);
      const { gap } = FRONT_MATTER_STYLES[largePrint ? 'largePrint' : 'standard'].notes;
      expect(page.texts.map((t) => t.text)).toEqual(['Notes']);
      expect(page.rules.length).toBeGreaterThan(10);
      const ys = page.rules.map((r) => r.from.y);
      ys.slice(1).forEach((y, i) => expect(ys[i]! - y).toBeCloseTo(gap, 6));
      expect(ys.at(-1)! - box.y).toBeLessThan(gap + 1);
      expectInside(page, box, largePrint);
    }
  });
});

describe('front matter in the layout', () => {
  const book = (patch: Partial<BookSpec>): BookSpec => ({ ...defaultBookSpec(), ...patch });
  const issues = (spec: BookSpec) => layoutBook(spec, { wordLists, year: 2026 }).issues.filter((i) => i.code === 'front-matter-doesnt-fit' || i.code === 'unsupported-character');

  it('reports front matter that doesn’t fit, naming the field', () => {
    expect(issues(book({}))).toEqual([]);
    expect(issues(book({ trim: '5x8', title: 'Supercalifragilisticexpialidocious'.repeat(2) }))).toEqual([
      { code: 'front-matter-doesnt-fit', severity: 'error', path: 'title', message: `The title doesn’t fit on the title page in a ${getTrim('5x8').label} book, even at 20 pt on 5 lines. Shorten it.` },
    ]);
    // Off, the title page isn't laid out, so the title can't be a problem.
    expect(issues(book({ trim: '5x8', title: 'Supercalifragilisticexpialidocious'.repeat(2), frontMatter: { title: false, copyright: false, belongsTo: true, howToPlay: true } }))).toEqual([]);
  });

  it('reports a character the PDF fonts can’t print, but not the copyright placeholders', () => {
    expect(issues(book({ author: 'Łukasz' }))).toEqual([
      { code: 'unsupported-character', severity: 'error', path: 'author', message: 'The author has “Ł”, which the book’s fonts can’t print. Use Latin letters, digits and common punctuation.' },
    ]);
    expect(issues(book({ copyrightText: '© {year} {title} by {author} 🙂' })).map((i) => i.path)).toEqual(['copyrightText']);
    expect(issues(book({ numbering: 'per-section', sections: [{ ...defaultSection('sudoku'), title: 'Sudoku ★' }] })).map((i) => i.path)).toEqual(['sections[0].title']);
    expect(issues(book({ sections: [{ ...defaultSection('sudoku'), title: 'Sudoku ★' }] }))).toEqual([]);
  });

  it('puts the solutions heading on the first solutions page only, with the slots below it', () => {
    const layout = layoutBook(book({ sections: [{ ...defaultSection('sudoku'), count: 30 }, { ...defaultSection('maze', 's2'), count: 20 }] }), { wordLists, year: 2026 });
    const solutions = layout.pages.filter((p) => p.kind === 'solutions');
    expect(solutions.length).toBeGreaterThan(3);
    expect(solutions[0]!.heading?.text).toBe('Solutions');
    for (const p of solutions.slice(1)) expect(p.heading).toBeNull();
    for (const p of layout.pages.filter((q) => q.kind !== 'solutions')) expect(p.heading).toBeNull();
    const { heading } = solutions[0]!;
    const below = heading!.baseline + fontMetrics(heading!.font).descent * heading!.size;
    for (const slot of solutions[0]!.slots) expect(slot.box.y + slot.box.height).toBeLessThan(below);
    // Later pages use their whole body.
    expect(solutions[1]!.slots[0]!.box.y + solutions[1]!.slots[0]!.box.height).toBeCloseTo(solutions[1]!.body.y + solutions[1]!.body.height, 6);
  });
});
