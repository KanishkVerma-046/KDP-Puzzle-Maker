import { describe, expect, it } from 'vitest';
import { contentBox, getTrim, gutterFor, inToPt, interiorPageSize, marginsFor } from '@lib/kdp';
import { fontMetrics, pageNumberBand } from '@lib/pdf/fit';
import { createRng } from '@lib/puzzles/rng';
import { loadWordLists } from '@lib/wordlists/catalog';
import { layoutBook, type BookLayout } from './layout';
import { BLANK_PAGES_NOTE, planBook, PUZZLES_PER_PAGE, type PlanBlock } from './plan';
import { defaultBookSpec, defaultSection, validateBookSpec, type BookSpec, type SectionSpec } from './spec';

const wordLists = Object.fromEntries(loadWordLists().map((list) => [list.id, list]));
const context = { wordLists };

const book = (patch: Partial<BookSpec> = {}): BookSpec => ({ ...defaultBookSpec(), ...patch });
const MIXED: SectionSpec[] = [
  { ...defaultSection('wordsearch'), count: 40, perPage: 1 },
  { ...defaultSection('sudoku', 's2'), count: 50, perPage: 4 },
  { ...defaultSection('maze', 's3'), count: 20, perPage: 2 },
];

/** The planBook input a spec stands for. */
const planOf = (spec: BookSpec) =>
  planBook({
    sections: spec.sections.map((s) => ({ type: s.type, count: s.count, perPage: s.perPage, solutionsPerPage: spec.solutions.perPage })),
    frontMatter: spec.frontMatter,
    startOnRight: spec.startOnRight,
    solutions: spec.solutions.include,
    trim: getTrim(spec.trim),
    paper: spec.paper,
  });

/** Every page's kind (and type or section), page by page, from planBook's blocks. */
function pagesFromPlan(blocks: readonly PlanBlock[]) {
  return blocks.flatMap((b) =>
    Array.from({ length: b.pages }, (_, i) => ({
      number: b.firstPage + i,
      kind: b.kind,
      ...('type' in b && { type: b.type }),
      ...('section' in b && { section: b.section }),
    })),
  );
}

const shape = (layout: BookLayout) =>
  layout.pages.map((p) => ({ number: p.number, kind: p.kind, ...(p.type && { type: p.type }), ...(p.section !== undefined && { section: p.section }) }));

describe('layoutBook and planBook agree', () => {
  it('on page count and every block’s pages, over many random specs', () => {
    const rng = createRng('layout-property');
    const trims = ['8.5x11', '8x10', '6x9', '5x8', '7x10', '8.5x8.5'];
    for (let run = 0; run < 150; run++) {
      const sections = Array.from({ length: rng.int(1, 4) }, (_, i): SectionSpec => {
        const type = rng.pick(['wordsearch', 'sudoku', 'maze'] as const);
        return { ...defaultSection(type, `s${i + 1}`), count: rng.int(1, 120), perPage: rng.pick(PUZZLES_PER_PAGE) };
      });
      const spec = book({
        sections,
        trim: rng.pick(trims),
        startOnRight: rng.bool(),
        frontMatter: { title: rng.bool(), copyright: rng.bool(), belongsTo: rng.bool(), howToPlay: rng.bool() },
        solutions: { include: rng.bool(0.8), perPage: rng.int(4, 9) },
        pageNumbers: { show: rng.bool(), position: rng.pick(['outside', 'centre'] as const) },
      });
      const plan = planOf(spec);
      const layout = layoutBook(spec, context);
      const label = `run ${run}`;
      expect(layout.pageCount, label).toBe(plan.totalPages);
      expect(layout.pages, label).toHaveLength(plan.totalPages);
      expect(layout.plan, label).toEqual(plan);
      expect(shape(layout), label).toEqual(pagesFromPlan(plan.blocks));
    }
  });
});

describe('sides and page numbers', () => {
  const layout = layoutBook(book({ sections: MIXED }), context);

  it('puts odd pages on the right and even pages on the left', () => {
    for (const page of layout.pages) expect(page.side).toBe(page.number % 2 === 1 ? 'right' : 'left');
  });

  it('starts each section and the solutions on a right-hand page, with a blank before when needed', () => {
    const firsts = layout.plan.blocks.filter((b) => b.kind === 'puzzles' || (b.kind === 'solutions' && b.section === 0));
    for (const b of firsts) expect(layout.pages[b.firstPage - 1]!.side).toBe('right');
    const blanks = layout.plan.blocks.filter((b) => b.kind === 'blank' && b.reason === 'start-on-right');
    expect(blanks.length).toBeGreaterThan(0);
    for (const b of blanks) expect(layout.pages[b.firstPage - 1]!.kind).toBe('blank');
  });

  it('numbers puzzle and solutions pages with their own page number; front matter and blanks show none', () => {
    const numbered = layout.pages.filter((p) => p.pageNumber);
    expect(numbered[0]).toBe(layout.pages.find((p) => p.kind === 'puzzles'));
    for (const page of layout.pages) {
      if (page.kind === 'puzzles' || page.kind === 'solutions') expect(page.pageNumber?.text, `page ${page.number}`).toBe(String(page.number));
      else expect(page.pageNumber, `page ${page.number}`).toBeNull();
    }
    const off = layoutBook(book({ sections: MIXED, pageNumbers: { show: false, position: 'outside' } }), context);
    expect(off.pages.every((p) => p.pageNumber === null)).toBe(true);
  });

  it('numbers the copyright, belongs-to and how-to-play pages too with frontMatterNumbers, never the title page or blanks', () => {
    const front = layoutBook(book({ sections: MIXED, frontMatterNumbers: true }), context);
    expect(front.pages.filter((p) => p.kind === 'how-to-play')).toHaveLength(3);
    for (const page of front.pages) {
      if (page.kind === 'title' || page.kind === 'blank') expect(page.pageNumber, `page ${page.number}`).toBeNull();
      else expect(page.pageNumber?.text, `page ${page.number}`).toBe(String(page.number));
    }
  });

  it('keeps the footer band inside the content box, and gives the body the box above it', () => {
    const band = pageNumberBand(false);
    for (const page of layout.pages) {
      const { content, body } = page;
      expect(body).toEqual({ x: content.x, y: content.y + band, width: content.width, height: content.height - band });
      if (!page.pageNumber) continue;
      const m = fontMetrics(page.pageNumber.font);
      expect(page.pageNumber.baseline + m.descent * page.pageNumber.size).toBeGreaterThanOrEqual(content.y - 1e-9);
      expect(page.pageNumber.baseline + m.ascent * page.pageNumber.size).toBeLessThanOrEqual(body.y + 1e-9);
      expect(page.pageNumber.x).toBeGreaterThanOrEqual(content.x - 1e-9);
    }
    const off = layoutBook(book({ sections: MIXED, pageNumbers: { show: false, position: 'outside' } }), context);
    for (const page of off.pages) expect(page.body).toEqual({ x: page.content.x, y: page.content.y, width: page.content.width, height: page.content.height });
  });

  it('puts numbers on the outside edge, or centred', () => {
    const right = layout.pages.find((p) => p.pageNumber && p.side === 'right')!;
    const left = layout.pages.find((p) => p.pageNumber && p.side === 'left')!;
    expect(left.pageNumber!.x).toBe(left.content.x);
    expect(right.pageNumber!.x).toBeGreaterThan(right.content.x + right.content.width / 2);
    const centred = layoutBook(book({ sections: MIXED, pageNumbers: { show: true, position: 'centre' } }), context);
    const n = centred.pages.find((p) => p.pageNumber)!;
    expect(n.pageNumber!.x).toBeGreaterThan(n.content.x);
    expect(n.pageNumber!.x).toBeLessThan(n.content.x + n.content.width / 2);
  });
});

describe('margins', () => {
  /** A one-section word search book whose content ends on page 151, so KDP prints 152. */
  function crossingBand() {
    for (let count = 100; count < 200; count++) {
      const spec = book({ sections: [{ ...defaultSection('wordsearch'), count }], solutions: { include: true, perPage: 6 } });
      const plan = planOf(spec);
      if (plan.pagesBeforeRounding === 151) return { spec, plan };
    }
    throw new Error('no count gives 151 pages');
  }

  it('works out the final page count first, then the gutter for it: 151 pages print as 152, in the 151–300 band', () => {
    const { spec, plan } = crossingBand();
    expect(plan.totalPages).toBe(152);
    // Without the start-on-right blanks and the closing blank the content would sit in the first band.
    expect(plan.totalPages - plan.blankPages).toBeLessThanOrEqual(150);
    const layout = layoutBook(spec, context);
    const margins = marginsFor({ pageCount: 152, bleed: false, profile: 'recommended' });
    expect(layout.margins).toEqual(margins);
    expect(gutterFor(152)).toBeGreaterThan(gutterFor(150));
    expect(layout.pages[0]!.content).toEqual(contentBox({ trim: getTrim(spec.trim), pageCount: 152, pageNumber: 1, bleed: false }));
    expect(layout.pages[0]!.content.x).toBe(inToPt(margins.inside));
  });

  it('mirrors the content box on left and right pages', () => {
    const spec = book({ sections: MIXED, trim: '6x9', bleed: true, margins: 'minimum' });
    const layout = layoutBook(spec, context);
    const width = inToPt(interiorPageSize(getTrim('6x9'), { bleed: true }).width);
    const right = layout.pages[0]!.content;
    const left = layout.pages[1]!.content;
    expect(left.width).toBe(right.width);
    expect(left.height).toBe(right.height);
    expect(left.y).toBe(right.y);
    expect(width - (left.x + left.width)).toBeCloseTo(right.x, 9);
    expect(right.x).toBe(inToPt(layout.margins.inside));
    expect(left.x).toBe(inToPt(layout.margins.outside));
    for (const page of layout.pages) expect(page.content).toEqual(page.side === 'right' ? right : left);
  });

  it('lays out a book outside KDP’s page range with the nearest gutter band, and says why it can’t print', () => {
    const layout = layoutBook(book({ sections: [{ ...defaultSection('sudoku'), count: 4, perPage: 4 }], frontMatter: { title: false, copyright: false, belongsTo: false, howToPlay: false } }), context);
    expect(layout.pageCount).toBeLessThan(24);
    expect(layout.margins).toEqual(marginsFor({ pageCount: 24, bleed: false, profile: 'recommended' }));
    expect(layout.issues.map((i) => i.code)).toContain('page-count-too-low');
  });
});

describe('slots and labels', () => {
  const puzzleLabels = (layout: BookLayout) => layout.pages.filter((p) => p.kind === 'puzzles').flatMap((p) => p.slots.map((s) => s.label));
  const solutionLabels = (layout: BookLayout) => layout.pages.filter((p) => p.kind === 'solutions').flatMap((p) => p.slots.map((s) => s.label));

  it('numbers puzzles across the book, and each solution carries its puzzle’s label', () => {
    const layout = layoutBook(book({ sections: MIXED }), context);
    const labels = puzzleLabels(layout);
    expect(labels).toEqual(Array.from({ length: 110 }, (_, i) => `Puzzle ${i + 1}`));
    expect(solutionLabels(layout)).toEqual(labels);
  });

  it('numbers each section from 1 under its title with per-section numbering', () => {
    const layout = layoutBook(book({ sections: MIXED, numbering: 'per-section' }), context);
    const labels = puzzleLabels(layout);
    expect(labels.slice(0, 2)).toEqual(['Word Search 1', 'Word Search 2']);
    expect(labels[40]).toBe('Sudoku 1');
    expect(labels.at(-1)).toBe('Maze 20');
    expect(solutionLabels(layout)).toEqual(labels);
  });

  it('gives each puzzle page one slot per puzzle and each solutions page one per solution, in section order', () => {
    const layout = layoutBook(book({ sections: MIXED }), context);
    for (const block of layout.plan.blocks) {
      if (block.kind !== 'puzzles' && block.kind !== 'solutions') continue;
      const pages = layout.pages.slice(block.firstPage - 1, block.lastPage);
      const slots = pages.flatMap((p) => p.slots);
      expect(slots.map((s) => s.index)).toEqual(Array.from({ length: block.items }, (_, i) => i));
      expect(slots.every((s) => s.section === block.section)).toBe(true);
      expect(pages.at(-1)!.slots).toHaveLength(block.lastPageItems);
      for (const page of pages) for (const slot of page.slots) {
        expect(slot.box.x).toBeGreaterThanOrEqual(page.body.x - 1e-9);
        expect(slot.box.y).toBeGreaterThanOrEqual(page.body.y - 1e-9);
        expect(slot.box.x + slot.box.width).toBeLessThanOrEqual(page.body.x + page.body.width + 1e-9);
        expect(slot.box.y + slot.box.height).toBeLessThanOrEqual(page.body.y + page.body.height + 1e-9);
      }
    }
    // One puzzle per page: the slot is the whole body.
    const first = layout.pages.find((p) => p.kind === 'puzzles')!;
    expect(first.slots[0]!.box).toEqual(first.body);
  });

  it('centres the rows a section’s last page uses when it leaves rows empty', () => {
    // 6 sudoku 4 a page: the last page holds 2, one row of the 2 × 2 grid.
    const layout = layoutBook(book({ sections: [{ ...defaultSection('sudoku'), count: 22, perPage: 4 }] }), context);
    const pages = layout.pages.filter((p) => p.kind === 'puzzles');
    const full = pages[0]!.slots;
    const last = pages.at(-1)!;
    expect(last.slots).toHaveLength(2);
    const { body } = last;
    const above = body.y + body.height - (last.slots[0]!.box.y + last.slots[0]!.box.height);
    const below = last.slots[0]!.box.y - body.y;
    expect(above).toBeCloseTo(below, 6);
    expect(above).toBeGreaterThan(0);
    // Same cells, only moved down; a full page keeps its grid from the top to the bottom.
    expect(last.slots.map((s) => [s.box.x, s.box.width, s.box.height])).toEqual(full.slice(0, 2).map((s) => [s.box.x, s.box.width, s.box.height]));
    expect(Math.min(...full.map((s) => s.box.y))).toBeCloseTo(pages[0]!.body.y, 9);
  });

  it('titles word searches after their theme list, in rotation', () => {
    const spec = book({ sections: [{ ...defaultSection('wordsearch'), count: 5, words: { source: 'themes', themes: ['animals', 'ocean'] } }] });
    const slots = layoutBook(spec, context).pages.filter((p) => p.kind === 'puzzles').flatMap((p) => p.slots);
    expect(slots.map((s) => s.title)).toEqual(['Animals', 'Ocean', 'Animals', 'Ocean', 'Animals']);
    const custom = book({ sections: [{ ...defaultSection('wordsearch'), count: 2, words: { source: 'custom', list: wordLists.animals!.words } }] });
    expect(layoutBook(custom, context).pages.flatMap((p) => p.slots).every((s) => s.title === undefined)).toBe(true);
  });
});

describe('issues', () => {
  const codes = (layout: BookLayout) => layout.issues.map((i) => i.code);
  const fitIssue = (layout: BookLayout) => layout.issues.find((i) => i.code === 'puzzles-dont-fit');

  it('has none for the default book, apart from the blank-page note', () => {
    const layout = layoutBook(defaultBookSpec(), context);
    expect(layout.issues.filter((i) => i.severity === 'error')).toEqual([]);
  });

  it('names the section and suggests the counts that fit when sudoku is too crowded', () => {
    const spec = book({ trim: '6x9', largePrint: true, sections: [{ ...defaultSection('sudoku'), perPage: 4 }] });
    const issue = fitIssue(layoutBook(spec, context))!;
    expect(issue).toMatchObject({ severity: 'error', section: 0, path: 'sections[0].perPage' });
    expect(issue.message).toMatch(/^Section 1 \(Sudoku\): 4 per page doesn’t fit a large-print 6 × 9 in book; choose 1( or 2)?\.$/);
  });

  it('suggests the largest maze that fits when no count can hold the size', () => {
    const spec = book({ trim: '5x8', sections: [{ ...defaultSection('maze'), audience: 'kids', size: { cols: 20, rows: 30 } }] });
    const issue = fitIssue(layoutBook(spec, context))!;
    expect(issue).toMatchObject({ section: 0, path: 'sections[0].size' });
    expect(issue.message).toMatch(/^Section 1 \(Maze\): a 20 × 30 maze doesn’t fit a 5 × 8 in book at 1 per page; choose at most \d+ × \d+ squares\.$/);
  });

  it('suggests a smaller grid when a word search can’t fit at any count', () => {
    const spec = book({ trim: '5x8', largePrint: true, sections: [{ ...defaultSection('wordsearch'), gridSize: 25, wordsPerPuzzle: 25 }] });
    const issue = fitIssue(layoutBook(spec, context))!;
    expect(issue.section).toBe(0);
    expect(issue.message).toMatch(/^Section 1 \(Word Search\): /);
  });

  it('checks solutions per page with the answer thumbnails, naming the section', () => {
    const spec = book({ trim: '5x8', sections: [{ ...defaultSection('wordsearch'), gridSize: 10, wordsPerPuzzle: 10 }], solutions: { include: true, perPage: 9 } });
    const issue = layoutBook(spec, context).issues.find((i) => i.code === 'solutions-dont-fit')!;
    expect(issue).toMatchObject({ severity: 'error', section: 0, path: 'solutions.perPage' });
    expect(issue.message).toMatch(/^Solutions for section 1 \(Word Search\): 9 per page don’t fit a 5 × 8 in book; choose [1-8]( to [1-8])?\.$/);
    expect(codes(layoutBook({ ...spec, solutions: { include: false, perPage: 9 } }, context))).not.toContain('solutions-dont-fit');
    // When no count fits, the thumbnail's own reason says what to change.
    const huge = { ...spec, largePrint: true, largePrintAnswers: 'full' as const, sections: [{ ...defaultSection('wordsearch'), gridSize: 25, wordsPerPuzzle: 10 }] };
    const none = layoutBook(huge, context).issues.find((i) => i.code === 'solutions-dont-fit')!;
    expect(none.message).toMatch(/^Solutions for section 1 \(Word Search\): 9 per page don’t fit a large-print 5\s×\s8\sin book, nor do 1\. This 25 × 25 grid doesn’t fit in large print: /);
  });

  it('large print: compact answers fit 4 word search solutions a page; full-size answers offer only what fits at 16 pt', () => {
    const spec = book({ largePrint: true, sections: [{ ...defaultSection('wordsearch'), gridSize: 12, wordsPerPuzzle: 10 }], solutions: { include: true, perPage: 4 } });
    expect(spec.largePrintAnswers).toBe('compact');
    expect(codes(layoutBook(spec, context))).not.toContain('solutions-dont-fit');
    const full = layoutBook({ ...spec, largePrintAnswers: 'full' }, context).issues.find((i) => i.code === 'solutions-dont-fit')!;
    expect(full.message).toMatch(/^Solutions for section 1 \(Word Search\): 4 per page don’t fit a large-print 8\.5\s×\s11\sin book; choose 1\.$/);
    // A 10 × 10 grid fits two a page at 16 pt.
    const ten = { ...spec, largePrintAnswers: 'full' as const, sections: [{ ...defaultSection('wordsearch'), gridSize: 10, wordsPerPuzzle: 8 }] };
    expect(layoutBook(ten, context).issues.find((i) => i.code === 'solutions-dont-fit')!.message).toMatch(/choose 1 or 2\.$/);
    // Standard print ignores the option.
    const standard = { ...spec, largePrint: false };
    expect(layoutBook({ ...standard, largePrintAnswers: 'full' }, context).pages).toEqual(layoutBook(standard, context).pages);
  });

  it('reports KDP page limits from planBook and checks the interior with validateInterior', () => {
    const tooLong = layoutBook(book({ trim: '8.5x11', paper: 'black-cream', sections: [{ ...defaultSection('sudoku'), count: 500 }, { ...defaultSection('maze', 's2'), count: 500 }] }), context);
    expect(codes(tooLong)).toContain('page-count-too-high');
    expect(tooLong.issues.find((i) => i.code === 'page-count-too-high')!.message).toMatch(/550/);
    // Margins come from the KDP module for the final page count, so the interior check passes.
    expect(codes(layoutBook(book({ sections: MIXED }), context)).filter((c) => c.endsWith('too-small'))).toEqual([]);
  });

  it('states the blank page count with KDP’s note, and no threshold', () => {
    const layout = layoutBook(book({ sections: MIXED }), context);
    const note = layout.issues.find((i) => i.code === 'blank-pages')!;
    expect(note.severity).toBe('note');
    const n = layout.plan.blankPages;
    expect(note.message).toBe(`This book has ${n} blank ${n === 1 ? 'page' : 'pages'}. ${BLANK_PAGES_NOTE}`);
  });

  it('passes on the spec’s own issues, with their paths', () => {
    const { spec } = validateBookSpec({});
    const bad = { ...spec, sections: [{ ...defaultSection('sudoku'), count: 0 }] } as BookSpec;
    const layout = layoutBook(bad, context);
    expect(layout.issues[0]).toMatchObject({ code: 'spec', severity: 'error', path: 'sections[0].count' });
    expect(layout.spec.sections[0]!.count).toBe(50);
  });

  it('names the page size in plain words: never “in in” or “in pages”', () => {
    const crowded: SectionSpec[] = [
      { ...defaultSection('wordsearch'), gridSize: 25, wordsPerPuzzle: 25, perPage: 4 },
      { ...defaultSection('sudoku', 's2'), perPage: 4 },
      { ...defaultSection('maze', 's3'), size: { cols: 60, rows: 60 }, perPage: 4 },
    ];
    const title = 'A Very Long Title That Keeps Going Well Past What Any Title Page Can Hold';
    const messages = ['8.5x11', '6x9', '5x8', '8.25x6'].flatMap((trim) =>
      [false, true].flatMap((largePrint) => {
        const spec = book({ trim, largePrint, title: title.repeat(3), subtitle: title, copyrightText: 'All rights reserved. '.repeat(60), sections: crowded, solutions: { include: true, perPage: 9 } });
        return layoutBook(spec, context).issues.map((i) => i.message);
      }),
    );
    expect(messages.filter((m) => m.includes('large-print')).length).toBeGreaterThan(0);
    expect(messages.some((m) => m.includes('an 8.5'))).toBe(true);
    for (const message of messages) expect(message).not.toMatch(/\bin\s+(in|pages)\b/);
  });
});

describe('determinism and speed', () => {
  it('gives an identical layout for the same spec', () => {
    const spec = book({ sections: MIXED, largePrint: true, trim: '8x10' });
    expect(layoutBook(spec, context)).toEqual(layoutBook(structuredClone(spec), context));
  });
});
