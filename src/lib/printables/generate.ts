import type { PdfFontId } from '@lib/pdf/fit';
import type { FontBytes, PrintablePackOptions, PrintablePackPuzzle } from '@lib/pdf';
import { exportPrintablePack, printablePackFonts } from '@lib/pdf';
import { wordSearchPresets } from '@lib/puzzles/wordsearch/presets';
import type { WordList } from '@lib/wordlists';
import { runJobNow } from '@lib/workers/run-now';
import type { JobItem } from '@lib/workers/protocol';
import { printableDate, printablePuzzleLabel, type PrintablePageSizeId, type PrintableSet } from './sets';

/*
 * A set's puzzles and PDFs, made in Node at build time with the makers' own code: the
 * puzzles through runJobNow (the worker's runJob), the PDF through the printable pack
 * renderer. Pure apart from the fonts the caller passes, so tests run it directly.
 */

/** The job items: puzzle N from list N mod the count, a pool of its words (wordsPerPuzzle of them). */
export function printableJobItems(set: PrintableSet, lists: ReadonlyMap<string, Pick<WordList, 'words'>>): JobItem[] {
  const preset = wordSearchPresets[set.difficulty];
  return Array.from({ length: set.puzzles }, (_, i) => {
    const id = set.wordLists[i % set.wordLists.length]!;
    const list = lists.get(id);
    if (!list) throw new Error(`Printable set "${set.id}": no word list "${id}".`);
    return {
      kind: 'wordsearch',
      label: printablePuzzleLabel(i),
      options: {
        words: list.words,
        ...(list.words.length > set.wordsPerPuzzle && { wordCount: set.wordsPerPuzzle }),
        size: set.gridSize,
        directions: [...preset.directions],
        filler: preset.filler,
      },
    };
  });
}

/** The set's puzzles with their titles: a single puzzle takes the set's puzzleTitle, a pack each list's title. */
export async function printablePuzzles(set: PrintableSet, lists: ReadonlyMap<string, Pick<WordList, 'title' | 'words'>>): Promise<PrintablePackPuzzle[]> {
  const results = await runJobNow({ jobId: set.id, bookSeed: set.seed, items: printableJobItems(set, lists) });
  return results.map((item, i) => {
    if (item?.type !== 'item' || item.kind !== 'wordsearch') {
      throw new Error(`Printable set "${set.id}": puzzle ${i + 1} could not be made${item?.type === 'item-error' ? `: ${item.message}` : ''}.`);
    }
    const title = set.puzzles === 1 ? set.puzzleTitle : lists.get(set.wordLists[i % set.wordLists.length]!)!.title;
    return { result: item.result, title };
  });
}

/** The pack options for a set on a page size (everything but fonts and metadata). */
export function printablePackOptions(set: PrintableSet, puzzles: readonly PrintablePackPuzzle[], pageSize: PrintablePageSizeId): PrintablePackOptions {
  return {
    kind: 'wordsearch',
    puzzles,
    numbered: set.puzzles > 1,
    answers: set.answers === 'pages' ? { layout: 'pages' } : { layout: 'key', perPage: set.answers },
    pageSize,
    largePrint: set.largePrint,
  };
}

/** The fonts a set's PDFs need. */
export const printableSetFonts = (set: PrintableSet): PdfFontId[] =>
  printablePackFonts({ answers: set.answers === 'pages' ? { layout: 'pages' } : { layout: 'key', perPage: set.answers }, largePrint: set.largePrint, pageSize: 'letter' });

/** The set's PDF on one page size: puzzles, then the answers, with the set's title and description as metadata. */
export function printablePdf(set: PrintableSet, puzzles: readonly PrintablePackPuzzle[], pageSize: PrintablePageSizeId, fonts: FontBytes): Promise<Uint8Array> {
  return exportPrintablePack({
    ...printablePackOptions(set, puzzles, pageSize),
    title: set.title,
    subject: set.description,
    fonts,
    creationDate: printableDate(set),
  });
}
