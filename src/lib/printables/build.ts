import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { markParts } from '@config/brand';
import { site } from '@config/site';
import { lightTokens } from '@lib/og/card';
import { BLANK_SUDOKU, JUMBO_PRINT, sudokuPackSheets, type FontBytes } from '@lib/pdf';
import { fontkit } from '@lib/pdf/fontkit';
import { PDF_FONT_FEATURES, PDF_FONTS, type BuiltInFontId, type PdfFontId } from '@lib/pdf/fonts';
import { mazePage } from '@lib/tools/maze-page';
import { sudokuPage } from '@lib/tools/sudoku-page';
import { wordSearchPage } from '@lib/tools/wordsearch-page';
import { loadWordLists } from '@lib/wordlists/catalog';
import { printableSet } from './catalog';
import { printableContent, printablePdf, printableSetFonts, type PrintableContent } from './generate';
import { PIN_MAX_BYTES, pinSvg } from './pin';
import { pageSvg, type GlyphSource, type PreviewPage } from './preview';
import { difficultyLabel, type PrintablePageSizeId, type PrintableSet } from './sets';

/*
 * The files of every printable set, made in Node when the site builds: the static endpoints
 * in src/pages/printables/ serve them, and the pages read their sizes. Everything is made
 * once per build (memoized by set), from the TTFs the PDF writer embeds. Never import this
 * from a page's client code: it reads files and loads resvg.
 */

// The build runs from the project root (astro.config.mjs does the same for the fonts).
const root = process.cwd();
const fontPath = (id: PdfFontId) => join(root, 'src/assets/fonts-pdf', PDF_FONTS[id as BuiltInFontId].file);

const fontBytes = new Map<PdfFontId, Uint8Array>();
function loadFont(id: PdfFontId): Uint8Array {
  let bytes = fontBytes.get(id);
  if (!bytes) fontBytes.set(id, (bytes = new Uint8Array(readFileSync(fontPath(id)))));
  return bytes;
}

type FontkitFont = ReturnType<typeof fontkit.create>;
const fontkitFonts = new Map<PdfFontId, FontkitFont>();
function fontkitFont(id: PdfFontId): FontkitFont {
  let font = fontkitFonts.get(id);
  if (!font) fontkitFonts.set(id, (font = fontkit.create(loadFont(id) as Buffer)));
  return font;
}

/** Glyphs from the PDF's TTFs with the PDF's features, placed by their widths: the PDF is not kerned. */
export const ttfGlyphs: GlyphSource = {
  layout(font, text) {
    const f = fontkitFont(font);
    const run = f.layout(text, PDF_FONT_FEATURES as unknown as string[]);
    return { glyphs: run.glyphs.map((g) => ({ id: g.id, advance: g.advanceWidth })), unitsPerEm: f.unitsPerEm };
  },
  outline(font, glyphId) {
    return fontkitFont(font).getGlyph(glyphId).path.toSVG();
  },
};

export interface PrintableFiles {
  set: PrintableSet;
  content: PrintableContent;
  pdfs: Record<PrintablePageSizeId, Uint8Array>;
  preview: string;
  pin: Uint8Array;
}

const PIN_FONTS = ['geist-medium', 'geist-semibold'] as const satisfies PdfFontId[];

function pinPng(set: PrintableSet, preview: string): Uint8Array {
  const tokens = lightTokens(readFileSync(join(root, 'src/styles/global.css'), 'utf8'));
  const { body: mark } = markParts(readFileSync(join(root, 'src/assets/brand/mark.svg'), 'utf8'));
  const semibold = fontkitFont('geist-semibold');
  const measure = (line: string, size: number) =>
    (semibold.layout(line).advanceWidth / semibold.unitsPerEm) * size - size * 0.02 * Math.max(0, line.length - 1);
  const svg = pinSvg({
    title: set.title,
    facts: pinFacts(set),
    siteName: site.name,
    host: new URL(site.url).host,
    mark,
    tokens,
    page: preview,
    measure,
  });
  const png = new Resvg(svg, {
    font: { fontFiles: PIN_FONTS.map(fontPath), loadSystemFonts: false, defaultFontFamily: 'Geist' },
  })
    .render()
    .asPng();
  if (png.length > PIN_MAX_BYTES) throw new Error(`Printable set "${set.id}": the pin image is ${png.length} bytes, over ${PIN_MAX_BYTES}.`);
  return new Uint8Array(png);
}

/** The pin's line of facts: "Free printable PDF · 24 puzzles · Answer key". */
function pinFacts(set: PrintableSet): string {
  if (set.type === 'sudoku-blank') return `Free printable PDF · ${set.perPage === 1 ? 'One blank grid' : `${set.perPage} blank grids`} a page`;
  if (set.type === 'maze') {
    const [run] = set.mazes;
    const what = set.puzzles === 1 ? `${difficultyLabel(set)} · ${run!.cols} × ${run!.rows}` : `${set.puzzles} mazes`;
    return `Free printable PDF · ${what} · Answer key`;
  }
  const count = set.type === 'wordsearch' && set.puzzles === 1 ? `${difficultyLabel(set)} · ${set.gridSize} × ${set.gridSize}` : set.puzzles === 1 ? difficultyLabel(set) : `${set.puzzles} puzzles`;
  return `Free printable PDF · ${count} · Answer key`;
}

/** The first page of the set's PDF (on Letter), as the page model the preview draws. */
function firstPage(set: PrintableSet, content: PrintableContent): { ok: true; page: PreviewPage } | { ok: false; error: string } {
  const common = { pageSize: 'letter', largePrint: set.largePrint, credit: null, mode: 'puzzle' } as const;
  if (content.type === 'wordsearch') {
    const first = content.puzzles[0]!;
    const jumbo = set.type === 'wordsearch' && set.jumbo === true;
    return wordSearchPage(first.result, { ...common, title: first.title, ...(set.puzzles > 1 && { puzzleNumber: 1 }), ...(jumbo && JUMBO_PRINT) });
  }
  if (content.type === 'maze' && set.type === 'maze') {
    const first = content.puzzles.slice(0, set.perPage);
    return mazePage(
      first.map((p) => p.result),
      {
        ...common,
        title: set.puzzleTitle,
        minCellSizeIn: first[0]!.minCellSizeIn,
        difficultyLabel: first[0]!.level,
        ...((set.perPage > 1 || set.puzzles > 1) && { firstNumber: 1 }),
      },
    );
  }
  if (content.type === 'sudoku') {
    const [sheet] = sudokuPackSheets(content.puzzles.map((p) => p.level), set.perPage as 1 | 2 | 3 | 4 | 6, { numbered: set.puzzles > 1 });
    return sudokuPage(sheet!.puzzles.map((i) => content.puzzles[i]!.result), { ...common, title: set.puzzleTitle, labels: sheet!.labels });
  }
  return sudokuPage(Array.from({ length: set.perPage }, () => BLANK_SUDOKU), { ...common, title: set.puzzleTitle, labels: { unlabelled: true } });
}

async function makeFiles(set: PrintableSet): Promise<PrintableFiles> {
  const lists = new Map(loadWordLists().map((list) => [list.id, list]));
  const content = await printableContent(set, lists);
  const fonts: FontBytes = Object.fromEntries(printableSetFonts(set).map((id) => [id, loadFont(id)]));
  const pdfs = {} as Record<PrintablePageSizeId, Uint8Array>;
  for (const size of set.pageSizes) pdfs[size] = await printablePdf(set, content, size, fonts);
  const page = firstPage(set, content);
  if (!page.ok) throw new Error(`Printable set "${set.id}": ${page.error}`);
  const preview = pageSvg(page.page, ttfGlyphs, { title: `${set.title}: the first page` });
  return { set, content, pdfs, preview, pin: pinPng(set, preview) };
}

const made = new Map<string, Promise<PrintableFiles>>();

/** A set's files, made the first time any page or endpoint asks for them in this build. */
export function printableFiles(id: string): Promise<PrintableFiles> {
  let files = made.get(id);
  if (!files) made.set(id, (files = makeFiles(printableSet(id))));
  return files;
}
