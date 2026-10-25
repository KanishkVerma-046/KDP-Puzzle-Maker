import { BLOCKLIST } from './blocklist';
import { DIRECTION_VECTORS, isDirection } from './directions';
import { normalizeWords } from './normalize';
import { findOccurrences, type Occurrence } from './scan';
import type { WordSearchResult } from './types';

export interface WordSearchVerification {
  ok: boolean;
  problems: string[];
}

const at = (o: Occurrence) => `row ${o.start.row}, column ${o.start.col} reading ${o.direction}`;

/**
 * Checks a finished puzzle: grid shape and letters, every placement spells its word
 * along its start and direction (an allowed one), every listed word appears only at its
 * placement, and no blocked word appears. A word that also reads inside one longer
 * placed word (CAT in CATS: a generation warning) is allowed, and so is a blocked word
 * inside a placed word. Never throws; reports problems instead.
 *
 * `blocklist` defaults to the one the puzzle was made with.
 */
export function verifyWordSearch(
  result: WordSearchResult,
  blocklist: readonly string[] = result.settings.blocklist ?? BLOCKLIST,
): WordSearchVerification {
  const problems: string[] = [];
  const { grid, placements, settings } = result;
  const { rows, cols } = settings;

  if (grid.length !== rows) problems.push(`Grid has ${grid.length} rows, expected ${rows}.`);
  grid.forEach((row, r) => {
    if (row.length !== cols) problems.push(`Grid row ${r} has ${row.length} cells, expected ${cols}.`);
    row.forEach((ch, c) => {
      if (!/^[A-Z]$/.test(ch)) problems.push(`Cell at row ${r}, column ${c} is "${ch}", not a letter A–Z.`);
    });
  });
  const letterAt = (row: number, col: number): string | undefined => grid[row]?.[col];

  let expected: { word: string; display: string }[] = [];
  try {
    expected = normalizeWords(settings.words).words;
  } catch (err) {
    problems.push(`Word list is invalid: ${(err as Error).message}`);
  }
  for (const { word, display } of expected) {
    if (!placements.some((p) => p.word === word)) problems.push(`Word "${display}" is not placed.`);
  }

  for (const p of placements) {
    const name = `Word "${p.display}"`;
    if (!expected.some((e) => e.word === p.word)) problems.push(`${name} is not in the word list.`);
    if (!isDirection(p.direction)) {
      problems.push(`${name} has an unknown direction "${String(p.direction)}".`);
      continue;
    }
    if (!settings.directions.includes(p.direction)) {
      problems.push(`${name} reads in direction ${p.direction}, which is not allowed.`);
    }
    const { dRow, dCol } = DIRECTION_VECTORS[p.direction];
    const followsLine =
      p.cells.length === p.word.length &&
      p.cells.every((c, i) => c.row === p.start.row + dRow * i && c.col === p.start.col + dCol * i);
    if (!followsLine) problems.push(`${name} has cells that do not follow its start and direction.`);
    const spelled = p.cells.map((c) => letterAt(c.row, c.col) ?? '?').join('');
    if (spelled !== p.word) problems.push(`${name} does not spell ${p.word} in the grid (reads ${spelled}).`);
  }

  // An occurrence is fine if it lies entirely inside one placement.
  const placedCells = placements.map((p) => new Set(p.cells.map((c) => `${c.row},${c.col}`)));
  const insidePlacement = (o: Occurrence) =>
    placedCells.some((set) => o.cells.every((c) => set.has(`${c.row},${c.col}`)));

  for (const { word, display } of expected) {
    const extra = findOccurrences(grid, word).filter((o) => !insidePlacement(o));
    if (extra.length > 0) {
      problems.push(`Word "${display}" appears more than once: also at ${extra.map(at).join('; ')}.`);
    }
  }
  for (const entry of blocklist) {
    const blocked = entry.toUpperCase();
    for (const o of findOccurrences(grid, blocked)) {
      if (!insidePlacement(o)) problems.push(`Grid contains the blocked word "${blocked}" at ${at(o)}.`);
    }
  }

  return { ok: problems.length === 0, problems };
}
