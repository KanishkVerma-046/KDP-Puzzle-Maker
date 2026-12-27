import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as fontkit from '@pdf-lib/fontkit';
import {
  decodePDFRawStream,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  PDFRef,
  PDFStream,
} from 'pdf-lib';
import { INTERIOR } from '@lib/kdp';
import {
  ANSWER_SHADE,
  isAllowedShade,
  LARGE_PRINT_COMPACT_ANSWER_MIN_FONT_PT,
  LARGE_PRINT_MIN_FONT_PT,
  SHADES,
  type Box,
  type DrawnElement,
  type BuiltInFontId,
  type PdfFontId,
} from '@lib/pdf';
import { PDF_FONTS } from '@lib/pdf/fonts';

/*
 * PDF verification harness, shared by every PDF test (T10 word search, T10b sudoku and
 * mazes, T15 books). Two halves:
 * - `inspectPdf(bytes)` parses a saved PDF back with pdf-lib: pages and their MediaBox,
 *   and every font with its embedded file, subset tag and ToUnicode map.
 * - `elementProblems(elements, box)` checks what a page recorded while drawing (every
 *   element's bounding box, line width, font size and fill) against the KDP rules.
 */

const FONT_DIR = join(process.cwd(), 'src/assets/fonts-pdf');

/** Reads the PDF fonts from the repo (the app fetches them; tests read the same files). */
export function loadFontBytes(
  ids: readonly PdfFontId[] = Object.keys(PDF_FONTS) as PdfFontId[],
): Partial<Record<PdfFontId, Uint8Array>> {
  const bytes: Partial<Record<PdfFontId, Uint8Array>> = {};
  for (const id of ids) bytes[id] = new Uint8Array(readFileSync(join(FONT_DIR, PDF_FONTS[id as BuiltInFontId].file)));
  return bytes;
}

export interface InspectedFont {
  /** BaseFont of the Type0 font, e.g. "GEISTR+Geist-Regular". */
  baseFont: string;
  /** Six uppercase letters and a plus: the PDF convention for a subset font. */
  subset: boolean;
  /** The embedded TrueType program (FontFile2), or null if the font isn't embedded. */
  fontFile: Uint8Array | null;
  /** CID → the text it stands for, from the ToUnicode CMap. */
  toUnicode: Map<number, string>;
}

export interface InspectedPdf {
  pageCount: number;
  pages: { mediaBox: Box }[];
  fonts: InspectedFont[];
  title: string | undefined;
  author: string | undefined;
  subject: string | undefined;
  producer: string | undefined;
  creator: string | undefined;
}

const streamBytes = (stream: PDFStream): Uint8Array =>
  stream instanceof PDFRawStream ? decodePDFRawStream(stream).decode() : stream.getContents();

/** Parses `beginbfchar` and `beginbfrange` entries of a ToUnicode CMap. */
function parseToUnicode(cmap: string): Map<number, string> {
  const map = new Map<number, string>();
  const utf16 = (hex: string) => {
    const units = hex.match(/.{4}/g)!.map((h) => parseInt(h, 16));
    return String.fromCharCode(...units);
  };
  for (const block of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const [, cid, text] of block[1]!.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
      map.set(parseInt(cid!, 16), utf16(text!));
    }
  }
  for (const block of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const [, lo, hi, text] of block[1]!.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
      const start = parseInt(text!, 16);
      for (let cid = parseInt(lo!, 16); cid <= parseInt(hi!, 16); cid++) {
        map.set(cid, String.fromCharCode(start + cid - parseInt(lo!, 16)));
      }
    }
  }
  return map;
}

export async function inspectPdf(bytes: Uint8Array): Promise<InspectedPdf> {
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  const { context } = pdf;
  const pages = pdf.getPages().map((page) => {
    const { x, y, width, height } = page.getMediaBox();
    return { mediaBox: { x, y, width, height } };
  });

  const lookupDict = (value: unknown): PDFDict | undefined => {
    const resolved = value instanceof PDFRef ? context.lookup(value) : value;
    return resolved instanceof PDFDict ? resolved : undefined;
  };
  const fonts: InspectedFont[] = [];
  for (const [, object] of context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFDict)) continue;
    if (object.get(PDFName.of('Type')) !== PDFName.of('Font')) continue;
    if (object.get(PDFName.of('Subtype')) !== PDFName.of('Type0')) continue;
    const baseFont = object.lookup(PDFName.of('BaseFont'), PDFName).decodeText();
    const descendants = object.lookup(PDFName.of('DescendantFonts'), PDFArray);
    const cidFont = lookupDict(descendants.get(0));
    const descriptor = lookupDict(cidFont?.get(PDFName.of('FontDescriptor')));
    // FontFile2: TrueType outlines; FontFile3: CFF (a seller's OTF).
    const fontFileRef = descriptor?.get(PDFName.of('FontFile2')) ?? descriptor?.get(PDFName.of('FontFile3'));
    const fontFile = fontFileRef ? context.lookup(fontFileRef, PDFStream) : undefined;
    const toUnicodeRef = object.get(PDFName.of('ToUnicode'));
    const toUnicode = toUnicodeRef ? context.lookup(toUnicodeRef, PDFStream) : undefined;
    fonts.push({
      baseFont,
      subset: /^[A-Z]{6}\+/.test(baseFont),
      fontFile: fontFile ? streamBytes(fontFile) : null,
      toUnicode: toUnicode ? parseToUnicode(new TextDecoder().decode(streamBytes(toUnicode))) : new Map(),
    });
  }

  return {
    pageCount: pdf.getPageCount(),
    pages,
    fonts,
    title: pdf.getTitle(),
    author: pdf.getAuthor(),
    subject: pdf.getSubject(),
    producer: pdf.getProducer(),
    creator: pdf.getCreator(),
  };
}

/** Problems with a parsed PDF's structure: page sizes and font embedding. Empty when it passes. */
export function pdfProblems(pdf: InspectedPdf, expectedPages: readonly { width: number; height: number }[]): string[] {
  const problems: string[] = [];
  if (pdf.pageCount !== expectedPages.length) {
    problems.push(`expected ${expectedPages.length} pages, got ${pdf.pageCount}`);
  }
  pdf.pages.forEach(({ mediaBox }, i) => {
    const want = expectedPages[i];
    if (!want) return;
    const same = mediaBox.x === 0 && mediaBox.y === 0 && mediaBox.width === want.width && mediaBox.height === want.height;
    if (!same) {
      problems.push(
        `page ${i + 1}: MediaBox ${mediaBox.x} ${mediaBox.y} ${mediaBox.width} ${mediaBox.height}, expected 0 0 ${want.width} ${want.height}`,
      );
    }
  });
  for (const font of pdf.fonts) {
    if (!font.fontFile) problems.push(`font ${font.baseFont} is not embedded (no FontFile2)`);
    if (!font.subset) problems.push(`font ${font.baseFont} is not marked as a subset`);
  }
  return problems;
}

/** Rounding slack for the "inside the box" check, in points (far below anything visible). */
const EPSILON = 1e-6;

/**
 * Problems with what a page drew, from its recorded elements: anything outside `box`, a
 * line under KDP's minimum weight, text under the minimum size (16 pt on a large-print
 * page, the credit line excepted), a fill at a shade that isn't allowed, an answer mark
 * in any shade but ANSWER_SHADE, puzzle text that isn't black. Empty when it passes.
 */
export function elementProblems(
  elements: readonly DrawnElement[],
  box: Box,
  {
    largePrint = false,
    compactAnswers = [],
    minText,
  }: {
    largePrint?: boolean;
    /**
     * Jumbo print (`JUMBO_PRINT`): grid letters (single-letter text items) need `letters` pt,
     * every other text item but the credit line `other` pt.
     */
    minText?: { letters: number; other: number };
    /**
     * Large print with `largePrintAnswers: 'compact'`: the answer thumbnails' grids. Text
     * inside one (grid letters and digits) needs 12 pt, not 16; their labels sit outside.
     */
    compactAnswers?: readonly Box[];
  } = {},
): string[] {
  const problems: string[] = [];
  elements.forEach((element, i) => {
    const what = element.kind === 'text' ? `text "${element.text}"` : `${element.kind} #${i}`;
    const shades =
      element.kind === 'text' ? [element.shade] : [element.stroke?.shade, element.fill].filter((s) => s !== undefined);
    if (element.role === 'answer') {
      for (const shade of shades) {
        if (shade !== ANSWER_SHADE) problems.push(`answer mark ${what} is at shade ${shade}, not ${ANSWER_SHADE}`);
      }
    } else if (element.kind === 'text' && element.shade !== SHADES.black) {
      problems.push(`${what} is at shade ${element.shade}, not black`);
    }
    if (largePrint && element.kind === 'text' && element.role !== 'credit') {
      const b = element.bbox;
      const inGrid = compactAnswers.some((g) => b.x >= g.x - EPSILON && b.y >= g.y - EPSILON && b.x + b.width <= g.x + g.width + EPSILON && b.y + b.height <= g.y + g.height + EPSILON);
      const min = inGrid ? LARGE_PRINT_COMPACT_ANSWER_MIN_FONT_PT : LARGE_PRINT_MIN_FONT_PT;
      if (element.size < min) problems.push(`${what} is ${element.size} pt, under ${min} pt for large print${inGrid ? ' answers' : ''}`);
    }
    if (minText && element.kind === 'text' && element.role !== 'credit') {
      const min = /^[A-Z]$/.test(element.text) ? minText.letters : minText.other;
      if (element.size < min) problems.push(`${what} is ${+element.size.toFixed(2)} pt, under ${min} pt for jumbo print`);
    }
    const b = element.bbox;
    if (
      b.x < box.x - EPSILON ||
      b.y < box.y - EPSILON ||
      b.x + b.width > box.x + box.width + EPSILON ||
      b.y + b.height > box.y + box.height + EPSILON
    ) {
      problems.push(`${what} at ${fmt(b)} lies outside the box ${fmt(box)}`);
    }
    if (element.kind === 'text' && element.size < INTERIOR.minFontSizePt) {
      problems.push(`${what} is ${element.size} pt, under ${INTERIOR.minFontSizePt} pt`);
    }
    if (element.kind === 'path') {
      if (element.stroke && element.stroke.width < INTERIOR.minLineWidthPt) {
        problems.push(`${what} has a ${element.stroke.width} pt line, under ${INTERIOR.minLineWidthPt} pt`);
      }
      if (element.stroke && !isAllowedShade(element.stroke.shade)) problems.push(`${what} strokes at shade ${element.stroke.shade}`);
      if (element.fill !== undefined && !isAllowedShade(element.fill)) problems.push(`${what} fills at shade ${element.fill}`);
    }
  });
  return problems;
}

const fmt = (b: Box) => `(${[b.x, b.y, b.width, b.height].map((n) => +n.toFixed(2)).join(', ')})`;

/** The outline and advance of a glyph, for comparing a subset font with its original. */
export function glyphShape(font: fontkit.Font, glyphId: number): { path: string; advance: number } {
  const glyph = font.getGlyph(glyphId);
  return { path: glyph.path.toSVG(), advance: glyph.advanceWidth };
}
