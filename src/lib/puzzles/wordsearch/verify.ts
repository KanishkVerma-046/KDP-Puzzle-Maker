import { BLOCKLISTS, type Blocklist } from './blocklist';
import { DIRECTION_VECTORS, isDirection } from './directions';
import { messageCells, normalizeMessage, withinMessage } from './message';
import { normalizeWords } from './normalize';
import { findAcrossGaps, findOccurrences, type Occurrence } from './scan';
import { gappedLines, isShapeId, shapeMask } from './shapes';
import type { WordSearchResult } from './types';

export interface WordSearchVerification {
  ok: boolean;
  problems: string[];
}

const at = (o: Occurrence) => `row ${o.start.row}, column ${o.start.col} reading ${o.direction}`;

/**
 * Checks a finished puzzle: grid shape and letters, every placement spells its word
 * along its start and direction (an allowed one), every listed word appears only at its
 * placement, no listed word contains a strict blocked word, and no blocked word of
 * either tier appears outside a placed word. A word that also reads inside one longer
 * placed word (CAT in CATS: a generation warning) is allowed, and so is a blocked word
 * wholly inside one placed word. Never throws; reports problems instead.
 *
 * `blocklist` defaults to the one the puzzle was made with: the custom one recorded in
 * its settings, else the built-in lists of its `blocklistVersion`.
 */
export function verifyWordSearch(
  result: WordSearchResult,
  blocklist?: Blocklist,
): WordSearchVerification {
  const problems: string[] = [];
  const { grid, placements, settings } = result;
  const { rows, cols } = settings;
  const lists = blocklist ?? settings.blocklist ?? BLOCKLISTS[settings.blocklistVersion];
  if (!lists) {
    problems.push(`Blocklist version ${settings.blocklistVersion} does not exist.`);
  }
  const strict = (lists?.strict ?? []).map((w) => w.toUpperCase());
  const gridOnly = (lists?.gridOnly ?? []).map((w) => w.toUpperCase());

  if (grid.length !== rows) problems.push(`Grid has ${grid.length} rows, expected ${rows}.`);
  const shape = settings.shape;
  const known = shape === undefined || (isShapeId(shape) && rows === cols);
  if (!known) problems.push(`The grid shape "${String(shape)}" is unknown or the grid isn’t square.`);
  const mask = shape !== undefined && known ? shapeMask(shape, rows) : null;
  grid.forEach((row, r) => {
    if (row.length !== cols) problems.push(`Grid row ${r} has ${row.length} cells, expected ${cols}.`);
    row.forEach((ch, c) => {
      if (mask && !mask[r]?.[c]) {
        if (ch !== '') problems.push(`Cell at row ${r}, column ${c} is outside the ${shape} shape but holds "${ch}".`);
      } else if (!/^[A-Z]$/.test(ch)) problems.push(`Cell at row ${r}, column ${c} is "${ch}", not a letter A–Z.`);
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
    const hit = strict.find((b) => word.includes(b));
    if (hit) problems.push(`Word "${display}" contains the blocked word "${hit}".`);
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
  const messageAt = new Map<string, number>();
  if (settings.message) {
    try {
      const { letters } = normalizeMessage(settings.message);
      const cells = messageCells(result);
      cells.forEach((c, i) => messageAt.set(`${c.row},${c.col}`, i));
      const spelled = cells.map((c) => letterAt(c.row, c.col) ?? '?').join('');
      if (spelled !== letters) problems.push(`The leftover letters do not spell the hidden message ${letters} (they read ${spelled}).`);
    } catch (err) {
      problems.push(`The hidden message is invalid: ${(err as Error).message}`);
    }
  }
  const insidePlacement = (o: Occurrence) =>
    placedCells.some((set) => o.cells.every((c) => set.has(`${c.row},${c.col}`))) ||
    withinMessage(o.cells.map((c) => messageAt.get(`${c.row},${c.col}`)));

  for (const { word, display } of expected) {
    const extra = findOccurrences(grid, word).filter((o) => !insidePlacement(o));
    if (extra.length > 0) {
      problems.push(`Word "${display}" appears more than once: also at ${extra.map(at).join('; ')}.`);
    }
  }
  for (const blocked of new Set([...strict, ...gridOnly])) {
    for (const o of findOccurrences(grid, blocked)) {
      if (!insidePlacement(o)) problems.push(`Grid contains the blocked word "${blocked}" at ${at(o)}.`);
    }
  }

  if (mask && shape !== undefined && grid.length === rows) {
    const letters = grid.flat();
    for (const { word, cells } of findAcrossGaps(letters, gappedLines(shape, rows), [...new Set([...strict, ...gridOnly])], cols)) {
      const inOneMessage = withinMessage(cells.map((i) => messageAt.get(`${Math.floor(i / cols)},${i % cols}`)));
      if (!inOneMessage) problems.push(`Grid reads the blocked word "${word}" across a gap in the shape, from row ${Math.floor(cells[0]! / cols)}, column ${cells[0]! % cols}.`);
    }
  }

  return { ok: problems.length === 0, problems };
}
