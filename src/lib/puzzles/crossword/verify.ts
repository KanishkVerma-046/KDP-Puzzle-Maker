import { normalizeWord } from '../wordsearch/normalize';
import { gridRows } from './generate';
import { MAX_CROSSWORD_SIDE } from './limits';
import { numberEntries } from './numbering';
import type { CrosswordResult } from './types';

/**
 * Checks a crossword from its grid and words: every run of two or more squares is one
 * listed word (so no letters touch by accident), every word reads as typed, the numbering
 * is right, the grid is one piece and no word is both placed and left out. Never throws.
 */
export function verifyCrossword(result: CrosswordResult): { ok: boolean; problems: string[] } {
  try {
    const { rows, entries, unplaced } = result;
    const height = rows.length;
    const width = rows[0]!.length;
    if (!height || height > MAX_CROSSWORD_SIDE || width > MAX_CROSSWORD_SIDE || rows.some((r) => r.length !== width || /[^A-Z.]/.test(r))) {
      return { ok: false, problems: ['The grid is the wrong shape.'] };
    }
    const problems: string[] = [];
    if ([...entries, ...unplaced].some((e) => normalizeWord(e.display).word !== e.word)) problems.push('A word doesn’t match the word as typed.');
    const words = [...entries, ...unplaced].map((e) => e.word);
    if (new Set(words).size !== words.length) problems.push('A word is listed twice.');
    if (gridRows(height, width, entries).join('/') !== rows.join('/')) problems.push('The grid does not hold the words as listed.');
    if (numberEntries(entries).map((e) => `${e.number} ${e.word}`).join() !== entries.map((e) => `${e.number} ${e.word}`).join()) problems.push('The numbering is wrong.');

    const open = (r: number, c: number) => r >= 0 && c >= 0 && r < height && c < width && rows[r]![c] !== '.';
    const listed = new Set(entries.map((e) => `${e.direction} ${e.row} ${e.col} ${e.word}`));
    let runs = 0;
    for (const direction of ['across', 'down'] as const) {
      const [dr, dc] = direction === 'across' ? [0, 1] : [1, 0];
      for (let r = 0; r < height; r++) {
        for (let c = 0; c < width; c++) {
          if (!open(r, c) || open(r - dr, c - dc)) continue;
          let word = '';
          for (let i = 0; open(r + dr * i, c + dc * i); i++) word += rows[r + dr * i]![c + dc * i];
          if (word.length === 1) continue;
          runs++;
          if (!listed.has(`${direction} ${r} ${c} ${word}`)) problems.push(`The letters “${word}” at row ${r + 1}, column ${c + 1} are not a listed word.`);
        }
      }
    }
    if (runs !== entries.length) problems.push('A listed word is not in the grid.');

    const cells = rows.join('');
    const reached = new Set<number>([cells.search(/[A-Z]/)]);
    for (const i of reached) {
      const r = Math.floor(i / width);
      const c = i % width;
      for (const [y, x] of [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]] as const) if (open(y, x)) reached.add(y * width + x);
    }
    if (reached.size !== cells.replaceAll('.', '').length) problems.push('The grid is not in one piece.');
    return { ok: problems.length === 0, problems };
  } catch (error) {
    return { ok: false, problems: [`The puzzle can’t be read: ${error instanceof Error ? error.message : String(error)}`] };
  }
}
