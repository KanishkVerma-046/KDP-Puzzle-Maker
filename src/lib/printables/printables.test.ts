import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { isLive, printablePages } from '@config/nav';
import { site } from '@config/site';
import { createDocument, printableLayout, renderPrintablePack, type PrintablePackPuzzle } from '@lib/pdf';
import { elementProblems, inspectPdf, loadFontBytes, pdfProblems } from '@lib/pdf/__tests__/harness';
import { wordSearchPresets } from '@lib/puzzles/wordsearch/presets';
import { verifyWordSearch } from '@lib/puzzles';
import { wordSearchPage } from '@lib/tools/wordsearch-page';
import { loadWordLists } from '@lib/wordlists/catalog';
import { printableFiles, ttfGlyphs } from './build';
import { printableSets } from './catalog';
import { printablePackOptions, printablePdf, printablePuzzles, printableSetFonts } from './generate';
import { PIN_MAX_BYTES, PIN_SIZE } from './pin';
import { pageSvg } from './preview';
import { printablePdfPath, printableSetProblems, PRINTABLE_PAGE_SIZES, type PrintableSet } from './sets';

const fonts = loadFontBytes();
const lists = new Map(loadWordLists().map((l) => [l.id, l]));
const counts = new Map([...lists].map(([id, l]) => [id, l.words.length]));
const sets = printableSets();

const good: PrintableSet = {
  id: 'test-set',
  page: '/christmas-word-search',
  type: 'wordsearch',
  title: 'Test set',
  puzzleTitle: 'Test',
  description: 'A test set.',
  audience: 'Kids',
  difficulty: 'easy',
  gridSize: 12,
  wordsPerPuzzle: 10,
  wordLists: ['animals'],
  puzzles: 1,
  perPage: 1,
  answers: 'pages',
  largePrint: false,
  seed: 1,
  date: '2026-11-04',
  pageSizes: ['letter', 'a4'],
};

/** Single capital letters drawn on a page, in drawing order: the grid's letters. */
const gridLetters = (texts: { kind: string; text?: string }[]) =>
  texts.filter((e) => e.kind === 'text' && /^[A-Z]$/.test(e.text!)).map((e) => e.text!);

describe('printableSetProblems', () => {
  it('accepts a well-formed set', () => {
    expect(printableSetProblems(good, 'test-set', counts)).toEqual([]);
  });

  it('names every problem', () => {
    const problems = printableSetProblems(
      { ...good, id: 'x', type: 'sudoku', gridSize: 30, wordLists: ['nope', 'christmas-kids'], wordsPerPuzzle: 30, puzzles: 0, perPage: 2, answers: 12, seed: -1, date: '4 Nov', pageSizes: ['letter', 'letter'] },
      'test-set',
      counts,
    );
    expect(problems).toEqual([
      'id "x" does not match the file name "test-set.json"',
      'type must be "wordsearch", got "sudoku"',
      'gridSize must be a whole number from 10 to 25',
      'word list "nope" doesn\'t exist (data/wordlists/nope.json)',
      'word list "christmas-kids" has 26 words, fewer than wordsPerPuzzle (30)',
      'puzzles must be a whole number from 1 to 50',
      'perPage must be 1: a word search takes a whole page',
      'answers must be "pages" or answers per page, 1 to 9',
      'seed must be a whole number from 0 to 4294967295',
      'date must be a day as YYYY-MM-DD',
      'pageSizes must list letter and/or a4, each once',
    ]);
  });
});

describe('the printable sets', () => {
  it('are valid, offered on a live page each, in Letter and A4', () => {
    expect(sets.length).toBe(9);
    const live = new Set(printablePages.filter(isLive).map((l) => l.href));
    for (const set of sets) {
      expect(live.has(set.page), set.id).toBe(true);
      expect(set.pageSizes, set.id).toEqual([...PRINTABLE_PAGE_SIZES]);
    }
  });

  it('give every page kids, adults and hard sets and a pack, and Christmas a large-print one', () => {
    const byPage = (page: string) => sets.filter((s) => s.page === page);
    for (const page of ['/christmas-word-search', '/thanksgiving-word-search']) {
      const ids = byPage(page).map((s) => s.id.replace(/^.*-word-search-/, ''));
      expect(ids).toEqual(expect.arrayContaining(['kids', 'adults', 'hard', 'pack']));
    }
    expect(byPage('/christmas-word-search').find((s) => s.largePrint)).toBeDefined();
    expect(sets.find((s) => s.id === 'christmas-word-search-pack')!.puzzles).toBe(10);
    expect(sets.find((s) => s.id === 'thanksgiving-word-search-pack')!.puzzles).toBe(6);
  });

  it('read across and down only for kids, every direction when hard', () => {
    for (const set of sets) {
      if (set.audience === 'Kids') expect(wordSearchPresets[set.difficulty].directions, set.id).toEqual(['E', 'S']);
      if (set.difficulty === 'hard') {
        expect(wordSearchPresets.hard.directions).toHaveLength(8);
        expect(set.gridSize, set.id).toBeGreaterThanOrEqual(18);
      }
    }
  });
});

describe.each(sets.map((s) => [s.id, s] as const))('%s', (_, set) => {
  it('makes valid puzzles with every word placed', { timeout: 30_000 }, async () => {
    const puzzles = await printablePuzzles(set, lists);
    expect(puzzles).toHaveLength(set.puzzles);
    for (const { result } of puzzles) {
      expect(verifyWordSearch(result).problems).toEqual([]);
      expect(result.placements).toHaveLength(set.wordsPerPuzzle);
      expect(result.grid).toHaveLength(set.gridSize);
      expect(result.warnings).toEqual([]);
    }
  });

  it('draws pages that pass every check, with answers that match the puzzles', { timeout: 60_000 }, async () => {
    const puzzles = await printablePuzzles(set, lists);
    for (const pageSize of set.pageSizes) {
      const doc = await createDocument({ title: set.title, author: site.name, fonts, record: true });
      const pages = renderPrintablePack(doc, printablePackOptions(set, puzzles, pageSize));
      for (const { page, content, box } of pages) {
        expect(elementProblems(page.elements, content, { largePrint: set.largePrint }), `${pageSize}`).toEqual([]);
        expect(elementProblems(page.elements.filter((e) => e.role !== 'credit'), box, { largePrint: set.largePrint })).toEqual([]);
        expect(page.elements.filter((e) => e.role === 'credit'), 'the credit line').toHaveLength(1);
      }
      const puzzlePages = pages.filter((p) => p.mode === 'puzzle');
      const answerPages = pages.filter((p) => p.mode === 'answer');
      expect(puzzlePages.map((p) => p.puzzles)).toEqual(puzzles.map((_, i) => [i]));
      // The answers come last and cover every puzzle once, in order.
      expect(pages.slice(puzzlePages.length).every((p) => p.mode === 'answer')).toBe(true);
      expect(answerPages.flatMap((p) => p.puzzles)).toEqual(puzzles.map((_, i) => i));
      for (const p of puzzlePages) expect(p.page.elements.some((e) => e.role === 'answer')).toBe(false);
      for (const p of answerPages) {
        // Each answer shows its puzzle's own grid, letter for letter, with one mark per word.
        const letters = gridLetters(p.page.elements);
        const expected = p.puzzles.flatMap((i) => puzzles[i]!.result.grid.flat());
        expect(letters).toEqual(expected);
        const marks = p.page.elements.filter((e) => e.role === 'answer').length;
        expect(marks).toBe(p.puzzles.reduce((sum, i) => sum + puzzles[i]!.result.placements.length, 0));
      }
      for (const p of puzzlePages) expect(gridLetters(p.page.elements)).toEqual(puzzles[p.puzzles[0]!]!.result.grid.flat());
      if (set.answers !== 'pages') expect(answerPages).toHaveLength(Math.ceil(set.puzzles / set.answers));
    }
  });

  it('exports PDFs with embedded fonts, the page size, metadata, and the same bytes every time', { timeout: 60_000 }, async () => {
    for (const pageSize of set.pageSizes) {
      const first = await printablePdf(set, await printablePuzzles(set, lists), pageSize, fonts);
      const again = await printablePdf(set, await printablePuzzles(set, lists), pageSize, fonts);
      expect(Buffer.from(again).equals(Buffer.from(first)), 'byte-identical').toBe(true);
      const pdf = await inspectPdf(first);
      const size = printableLayout(pageSize, { page: 1, credit: true, largePrint: set.largePrint }).size;
      const pageCount = set.puzzles + (set.answers === 'pages' ? set.puzzles : Math.ceil(set.puzzles / set.answers));
      expect(pdfProblems(pdf, Array.from({ length: pageCount }, () => size))).toEqual([]);
      expect(pdf.fonts.length).toBe(printableSetFonts(set).length);
      expect(pdf).toMatchObject({ title: set.title, subject: set.description, author: site.name, producer: site.name, creator: site.name });
    }
  });
});

describe('preview and pin', () => {
  const set = sets.find((s) => s.id === 'christmas-word-search-kids')!;

  it('draws the makers’ page model: one glyph per letter, placed as the PDF places it', async () => {
    const [puzzle] = await printablePuzzles(set, lists);
    const page = wordSearchPage(puzzle!.result, { pageSize: 'letter', largePrint: false, title: puzzle!.title, credit: null, mode: 'puzzle' });
    if (!page.ok) throw new Error(page.error);
    const svg = pageSvg(page.page, ttfGlyphs, { title: 'Test' });
    const glyphs = page.page.texts.reduce((n, t) => n + t.text.replace(/ /g, '').length, 0);
    expect(svg.match(/<use /g)).toHaveLength(glyphs);
    expect(svg).toContain(`viewBox="0 0 612 792"`);
    // A centred grid letter's glyph starts half its advance left of the cell centre.
    const letter = page.page.texts.find((t) => t.role === 'letter')!;
    const run = ttfGlyphs.layout(letter.font, letter.text);
    const left = letter.x - (run.glyphs[0]!.advance * letter.size) / run.unitsPerEm / 2;
    const r = (n: number) => Math.round(n * 100) / 100;
    expect(svg).toContain(`translate(${r(left)} ${r(letter.y)})`);
  });

  it('makes a 1000 × 1500 pin under the size limit, and the files once per build', async () => {
    const files = await printableFiles(set.id);
    expect(await printableFiles(set.id)).toBe(files);
    const png = Buffer.from(files.pin);
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([PIN_SIZE.width, PIN_SIZE.height]);
    expect(png.length).toBeLessThan(PIN_MAX_BYTES);
    expect(files.preview.length).toBeLessThan(40_000);
    expect(Object.keys(files.pdfs)).toEqual(['letter', 'a4']);
    expect(printablePdfPath(set, 'a4')).toBe('/printables/christmas-word-search-kids-a4.pdf');
  });
});

/*
 * Golden fingerprints: each set's puzzles (grid and placements) for its fixed seed. The
 * files are offered for download, so once the site launches these freeze with the engines'
 * outputVersion (docs/engines.md); before that they may be updated for intended changes.
 */
const GOLDEN: Record<string, string> = {
  'christmas-word-search-adults': 'a29e54202fbebd63',
  'christmas-word-search-hard': 'bff42fdce1793909',
  'christmas-word-search-kids': '7d558e55c8e31b11',
  'christmas-word-search-large-print': '3c1679ecdbacdc73',
  'christmas-word-search-pack': '3e886794f56f8b5e',
  'thanksgiving-word-search-adults': '901cdb2d0bf39f46',
  'thanksgiving-word-search-hard': 'c763b50cd1d721f3',
  'thanksgiving-word-search-kids': 'a17dae7ca9f128c7',
  'thanksgiving-word-search-pack': '890adc4d9e8cc3df',
};

describe('golden puzzles', () => {
  it.each(sets.map((s) => [s.id, s] as const))('%s', { timeout: 30_000 }, async (id, set) => {
    const puzzles: PrintablePackPuzzle[] = await printablePuzzles(set, lists);
    const hash = createHash('sha256')
      .update(JSON.stringify(puzzles.map((p) => [p.title, p.result.grid, p.result.placements])))
      .digest('hex')
      .slice(0, 16);
    expect(hash).toBe(GOLDEN[id]);
  });
});
