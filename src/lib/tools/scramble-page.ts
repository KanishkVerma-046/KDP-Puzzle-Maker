import { creditDefault, DisplayList, drawScrambleSheet, printableLayout, scrambleSheets, svgPage, type PrintablePageSize, type PuzzleMode, type ScrambleSet, type SvgPage } from '@lib/pdf/fit';
import { printedTitle } from '@lib/printable-text';

/*
 * The word scramble maker's pages for the web preview and Print: the PDF's own drawing
 * (drawScrambleSheet and the credit line) recorded as a display list and written as SVG,
 * so the preview is the page. Page order as in the PDF: the puzzle pages, then the answers.
 */

export interface ScramblePagesOptions extends ScrambleSet {
  pageSize: PrintablePageSize;
  credit: boolean | null;
  title: string;
}

export interface ScramblePages {
  puzzle: SvgPage[];
  answer: SvgPage[];
}

export function scramblePages(options: ScramblePagesOptions): { ok: true; pages: ScramblePages } | { ok: false; error: string } {
  const { pageSize, largePrint } = options;
  const set: ScrambleSet = { ...options, title: printedTitle(options.title, largePrint) };
  const sheets = scrambleSheets(set.results.length, set.perPage);
  const pages: ScramblePages = { puzzle: [], answer: [] };
  for (const [m, mode] of (['puzzle', 'answer'] as const satisfies readonly PuzzleMode[]).entries()) {
    for (let sheet = 0; sheet < sheets; sheet++) {
      const index = m * sheets + sheet;
      const layout = printableLayout(pageSize, { page: ((index % 2) + 1) as 1 | 2, credit: options.credit ?? creditDefault(pageSize), largePrint });
      const list = new DisplayList(layout.size.width, layout.size.height);
      const fit = drawScrambleSheet(list, layout.box, set, mode, sheet);
      if (!fit.ok) return { ok: false, error: fit.error };
      if (layout.credit) {
        const { text, font, size, x, baseline } = layout.credit;
        list.text(text, { x, y: baseline, font, size, role: 'credit' });
      }
      pages[mode].push(svgPage(list));
    }
  }
  return { ok: true, pages };
}
