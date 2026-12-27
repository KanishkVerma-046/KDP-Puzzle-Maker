import { createRng, type Rng } from '../rng';
import { resolveVersion } from '../versions';
import { BLOCKLISTS, type Blocklist } from './blocklist';
import {
  DIRECTION_AXIS,
  DIRECTION_VECTORS,
  DIRECTIONS,
  isDirection,
  type Direction,
} from './directions';
import { fillerWeights, LETTER_FREQUENCIES, LETTERS } from './filler';
import { blockedMessageProblem, clashInMessage, normalizeMessage, withinMessage, type NormalizedMessage } from './message';
import { normalizeWords, type NormalizedWord } from './normalize';
import { findAcrossGaps, findInCells } from './scan';
import { gappedLines, isShapeId, longestRun, SHAPE_IDS, SHAPE_MIN_SIZE, shapeMask, type ShapeId } from './shapes';
import type {
  Cell,
  FillerMode,
  Placement,
  WordSearchOptions,
  WordSearchResult,
  WordSearchSettings,
} from './types';

import { ENGINE_MIN_GRID_SIZE, MAX_GRID_SIZE, MIN_GRID_SIZE } from './limits';

export { ENGINE_MIN_GRID_SIZE, MAX_GRID_SIZE, MIN_GRID_SIZE };
export const DEFAULT_MAX_ATTEMPTS = 50_000;

/**
 * Bump when an algorithm change alters the output for existing settings and seeds, and
 * add a CHANGELOG.md entry. Old algorithms are not kept.
 */
export const WORD_SEARCH_OUTPUT_VERSION = 1;

/**
 * The words to place: all of them, or `wordCount` of the pool chosen by a fork of the
 * seed (the main sequence is untouched), in pool order. The whole pool is normalized
 * first, so a bad or duplicate word fails however the choice falls.
 */
function chooseWords({ words, wordCount, seed }: WordSearchOptions): readonly string[] {
  if (wordCount === undefined) return words;
  if (!Number.isInteger(wordCount) || wordCount < 1) {
    throw new Error(`wordCount must be a whole number from 1, got ${wordCount}.`);
  }
  if (wordCount > words.length) throw new Error(`The word list has ${words.length} words; this puzzle needs ${wordCount}.`);
  normalizeWords(words);
  const chosen = createRng(seed).fork('words').shuffle(words.map((_, i) => i)).slice(0, wordCount);
  return chosen.sort((a, b) => a - b).map((i) => words[i]!);
}

/** Placement rounds: the first, then retries, each from its own fork of the seed. */
const PLACEMENT_ROUNDS = 3;
/** Scan-and-refill passes per round before giving up on the filler. */
const REFILL_LIMIT = 100;

const FILLERS: readonly FillerMode[] = ['frequency', 'wordLetters'];

/**
 * Thrown when the words fit but the filler kept spelling a blocked word or an extra copy
 * of a listed word: bad luck with this seed, so another seed usually works (`runJob`
 * retries from a derived seed).
 */
export class WordSearchFillError extends Error {
  override readonly name = 'WordSearchFillError';
}

/** The words cannot all be placed in this grid: one is too long, or there is no room. */
export class WordSearchFitError extends Error {
  override readonly name = 'WordSearchFitError';
}

/** The words are placed, but they leave fewer unused cells than the hidden message has letters. */
export class WordSearchMessageError extends Error {
  override readonly name = 'WordSearchMessageError';
}

/**
 * The attempts `fallbackWordCounts` allows: the options as given, then each count taken from
 * the words that fit a line of the grid (the whole of them when the count is not smaller).
 * The list is checked whole first, so a bad or duplicate word fails as it always did.
 */
function attempts(options: WordSearchOptions, counts: readonly number[]): WordSearchOptions[] {
  for (const count of counts) {
    if (!Number.isInteger(count) || count < 1) throw new Error(`Each fallback word count must be a whole number from 1, got ${count}.`);
  }
  const { rows, cols } = resolveGrid(options);
  const directions = resolveDirections(options.directions);
  const longest = longestLine(resolveShape(options.shape, rows, cols), directions, rows, cols);
  const fits = normalizeWords(options.words).words.map(({ word }) => longest >= word.length);
  const pool = options.words.filter((_, i) => fits[i]);
  return [
    options,
    ...counts.map((count) => ({ ...options, words: pool, wordCount: count < pool.length ? count : undefined })),
  ].filter((attempt) => attempt.words.length > 0);
}

/**
 * Generates a word search puzzle. Pure and deterministic: the same options (including
 * the seed) always give the same grid and placements.
 *
 * Words are placed longest first at random positions and allowed directions, with
 * backtracking. Each round may make `maxAttempts` fit checks; a failed round retries
 * from a forked RNG. Empty cells are then filled, and the grid is scanned in all 8
 * directions: any extra copy of a listed word or any blocked word (either tier) that is
 * not wholly inside one placed word gets its filler cells redrawn, until the grid is
 * clean. A listed word containing a strict blocked word is rejected up front.
 *
 * Throws on invalid input (with a message naming the problem word or setting), when
 * the words cannot fit (`WordSearchFitError`, unless `fallbackWordCounts` gives fewer to
 * try), or when the filler cannot be cleaned (`WordSearchFillError`).
 */
export function generateWordSearch({ fallbackWordCounts, ...options }: WordSearchOptions): WordSearchResult {
  if (!fallbackWordCounts?.length) return generate(options);
  let failure: unknown;
  for (const attempt of attempts(options, fallbackWordCounts)) {
    try {
      return generate(attempt);
    } catch (error) {
      if (!(error instanceof WordSearchFitError)) throw error;
      failure = error;
    }
  }
  throw failure;
}

function generate(options: WordSearchOptions): WordSearchResult {
  const { words, warnings } = normalizeWords(chooseWords(options));
  const builtIn = resolveVersion('Blocklist', BLOCKLISTS, options.blocklistVersion);
  const frequency = resolveVersion(
    'Letter frequency',
    LETTER_FREQUENCIES,
    options.letterFrequencyVersion,
  );
  const custom = options.blocklist && resolveBlocklist(options.blocklist);
  const message = options.message?.trim() ? normalizeMessage(options.message) : null;
  const { strict, gridOnly } = custom ?? builtIn.value;
  const settings: WordSearchSettings = {
    words: words.map((w) => w.display),
    ...resolveGrid(options),
    directions: resolveDirections(options.directions),
    allowOverlap: options.allowOverlap ?? true,
    filler: resolveFiller(options.filler),
    maxAttempts: resolveMaxAttempts(options.maxAttempts),
    blocklistVersion: builtIn.version,
    letterFrequencyVersion: frequency.version,
    ...(custom ? { blocklist: custom } : {}),
    ...(message ? { message: message.display } : {}),
  };
  const { rows, cols, directions } = settings;
  const shape = resolveShape(options.shape, rows, cols);
  if (shape) settings.shape = shape;
  /** The cells that hold letters; undefined for a square, which is all of them. */
  const open = shape && shapeMask(shape, rows).flat();
  const grid = `${rows}×${cols}${shape ? ` ${shape}` : ''} grid`;
  const longest = longestLine(shape, directions, rows, cols);
  if (message) checkMessage(message, { strict, gridOnly }, words, warnings);

  for (const { word, display } of words) {
    const hit = strict.find((b) => word.includes(b));
    if (hit) throw new Error(`Word "${display}" contains the blocked word "${hit}". Choose another word.`);
    if (word.length > longest) {
      throw new WordSearchFitError(
        shape
          ? `Word "${display}" has ${word.length} letters, too long for a ${grid}, whose longest line ` +
              `in the chosen directions holds ${longest}. Try a larger grid, a shorter word or the square shape.`
          : `Word "${display}" has ${word.length} letters, too long for a ${grid} in the chosen directions.`,
      );
    }
  }

  // Longest first; ties keep the input order.
  const order = words
    .map((_, i) => i)
    .sort((a, b) => words[b].word.length - words[a].word.length || a - b);
  const targets: Target[] = [
    ...words.map((w) => ({ word: w.word, name: `"${w.display}"` })),
    ...[...new Set([...strict, ...gridOnly])].map((word) => ({ word, name: 'a blocked word' })),
  ];
  const weights = fillerWeights(
    settings.filler,
    words.map((w) => w.word),
    frequency.value,
  );
  const rng = createRng(options.seed);
  const gaps = shape ? { lines: gappedLines(shape, rows), words: [...new Set([...strict, ...gridOnly])] } : undefined;

  let unplaced: NormalizedWord[] | null = null;
  let repeated: string[] | null = null;
  /** The most unused cells a round left, when that was fewer than the message needs. */
  let free: number | null = null;
  for (let round = 0; round < PLACEMENT_ROUNDS; round++) {
    const placement = placeWords(
      order.map((i) => words[i].word),
      settings,
      rng.fork(`place-${round}`),
      open,
    );
    if (!placement.ok) {
      const missing = order.slice(placement.placedCount).map((i) => words[i]);
      if (!unplaced || missing.length < unplaced.length) unplaced = missing;
      continue;
    }
    if (message) {
      const unused = placement.letters.filter((l, i) => l === '' && (!open || open[i])).length;
      if (unused < message.letters.length) {
        free = Math.max(free ?? 0, unused);
        continue;
      }
    }
    const fill = fillGrid(placement, settings, targets, weights, rng.fork(`fill-${round}`), message?.letters ?? '', open, gaps);
    if (!fill.ok) {
      repeated = fill.repeated;
      continue;
    }

    const toCell = (i: number): Cell => ({ row: Math.floor(i / cols), col: i % cols });
    const placements: Placement[] = new Array(words.length);
    placement.placed.forEach(({ cells, direction }, k) => {
      const { word, display } = words[order[k]];
      const mapped = cells.map(toCell);
      placements[order[k]] = { word, display, start: mapped[0], direction, cells: mapped };
    });
    const letters = Array.from({ length: rows }, (_, r) => fill.letters.slice(r * cols, (r + 1) * cols));
    return {
      grid: letters,
      placements,
      warnings,
      seed: options.seed,
      settings,
      outputVersion: WORD_SEARCH_OUTPUT_VERSION,
    };
  }

  if (repeated) {
    throw new WordSearchFillError(
      `Could not keep ${[...new Set(repeated)].join(', ')} from appearing more than once in a ` +
        `${grid}. Try another seed, a larger grid or fewer words.` +
        (message ? ' The hidden message is part of the grid, so changing it may help too.' : ''),
    );
  }
  if (message && free !== null) {
    throw new WordSearchMessageError(
      `The hidden message has ${message.letters.length} letters, but this ${grid} leaves only ${free} cells free.`,
    );
  }
  const missing = unplaced ?? [];
  throw new WordSearchFitError(
    `Could not fit every word in a ${grid} (placed ${words.length - missing.length} ` +
      `of ${words.length}). These words did not fit: ${missing.map((w) => w.display).join(', ')}. ` +
      (shape ? 'Try a larger grid, fewer words or the square shape.' : 'Try a larger grid or fewer words.'),
  );
}

/** A message that spells a blocked word is refused; a listed word inside it only warns. */
function checkMessage(message: NormalizedMessage, lists: Blocklist, words: readonly NormalizedWord[], warnings: string[]): void {
  const blocked = blockedMessageProblem(message, lists);
  if (blocked) throw new Error(blocked);
  for (const { word, display } of words) {
    const clash = clashInMessage(message.letters, word);
    if (clash) warnings.push(`"${display}" also reads ${clash === 'backwards' ? 'backwards ' : ''}inside the hidden message, so solvers may find it there instead.`);
  }
}

interface Target {
  word: string;
  /** How errors name it. Blocked words are not spelled out in messages. */
  name: string;
}

interface Placed {
  cells: number[];
  direction: Direction;
}

type PlacementResult =
  | { ok: true; placed: Placed[]; letters: string[] }
  | { ok: false; placedCount: number };

/** Longest straight line in direction `d` that fits in the grid. */
function maxLength(d: Direction, rows: number, cols: number): number {
  const { dRow, dCol } = DIRECTION_VECTORS[d];
  if (dRow === 0) return cols;
  if (dCol === 0) return rows;
  return Math.min(rows, cols);
}

/** The longest word the grid can hold in these directions: in a shape, its longest unbroken run. */
function longestLine(shape: ShapeId | undefined, directions: readonly Direction[], rows: number, cols: number): number {
  return shape ? longestRun(shape, rows, directions) : Math.max(...directions.map((d) => maxLength(d, rows, cols)));
}

function resolveShape(shape: ShapeId | undefined, rows: number, cols: number): ShapeId | undefined {
  if (shape === undefined) return undefined;
  if (!isShapeId(shape)) throw new Error(`Unknown grid shape "${String(shape)}". Use ${SHAPE_IDS.join(', ')}, or none for a square.`);
  if (rows !== cols) throw new Error(`A shaped grid is square: rows and cols must match, got ${rows} and ${cols}.`);
  const min = SHAPE_MIN_SIZE[shape];
  if (rows < min) throw new Error(`The ${shape} shape needs a grid of at least ${min}×${min}, got ${rows}×${rows}.`);
  return shape;
}

/**
 * Depth-first placement with backtracking, words in the given order. Two words may
 * share a cell only if overlap is allowed, the letters match and they cross (never
 * along the same line, so one word never hides inside another's run).
 */
function placeWords(words: readonly string[], settings: WordSearchSettings, rng: Rng, open: readonly boolean[] | undefined): PlacementResult {
  const { rows, cols, directions, allowOverlap, maxAttempts } = settings;
  const size = rows * cols;
  const letters = new Array<string>(size).fill('');
  const uses = new Uint8Array(size);
  const axes = new Uint8Array(size);
  const placed: Placed[] = [];
  let checks = 0;
  let deepest = 0;

  // Every in-bounds (direction, start) pair for a word length, as dirIndex * size + start.
  const candidateCache = new Map<number, Int32Array>();
  const candidates = (len: number): Int32Array => {
    let list = candidateCache.get(len);
    if (!list) {
      const found: number[] = [];
      directions.forEach((d, di) => {
        const { dRow, dCol } = DIRECTION_VECTORS[d];
        for (let r = 0; r < rows; r++) {
          const endR = r + dRow * (len - 1);
          if (endR < 0 || endR >= rows) continue;
          for (let c = 0; c < cols; c++) {
            const endC = c + dCol * (len - 1);
            if (endC < 0 || endC >= cols) continue;
            if (open && !Array.from({ length: len }, (_, k) => (r + dRow * k) * cols + c + dCol * k).every((cell) => open[cell])) continue;
            found.push(di * size + r * cols + c);
          }
        }
      });
      list = Int32Array.from(found);
      candidateCache.set(len, list);
    }
    return list;
  };

  const place = (i: number): boolean => {
    deepest = Math.max(deepest, i);
    if (i === words.length) return true;
    const word = words[i];
    const pool = candidates(word.length).slice();
    let left = pool.length;
    // Draw candidates in random order without repeats (lazy Fisher–Yates).
    while (left > 0 && checks < maxAttempts) {
      const j = rng.int(0, left - 1);
      const candidate = pool[j];
      pool[j] = pool[--left];
      checks++;

      const direction = directions[Math.floor(candidate / size)];
      const start = candidate % size;
      const { dRow, dCol } = DIRECTION_VECTORS[direction];
      const step = dRow * cols + dCol;
      const axis = 1 << DIRECTION_AXIS[direction];
      let fits = true;
      for (let k = 0; k < word.length && fits; k++) {
        const cell = start + step * k;
        const current = letters[cell];
        if (current !== '') fits = allowOverlap && current === word[k] && (axes[cell] & axis) === 0;
      }
      if (!fits) continue;

      const cells = Array.from({ length: word.length }, (_, k) => start + step * k);
      cells.forEach((cell, k) => {
        letters[cell] = word[k];
        uses[cell]++;
        axes[cell] |= axis;
      });
      placed.push({ cells, direction });
      if (place(i + 1)) return true;
      placed.pop();
      for (const cell of cells) {
        axes[cell] &= ~axis;
        if (--uses[cell] === 0) letters[cell] = '';
      }
    }
    return false;
  };

  return place(0) ? { ok: true, placed, letters } : { ok: false, placedCount: deepest };
}

type FillResult = { ok: true; letters: string[] } | { ok: false; repeated: string[] };

/**
 * Fills empty cells, then scans for targets (listed and blocked words) in all 8
 * directions. An occurrence wholly inside one placement is fine (the word itself, or
 * a contained word or blocked word inside a longer listed word). Any other occurrence
 * gets its filler cells redrawn. One made only of placed letters cannot be fixed by
 * refilling, so the round fails and placement starts again.
 *
 * In a shape, only its cells (`open`) take letters, and blocked words are also looked for
 * along each line that leaves the shape and comes back (`gaps`), read as if it didn't.
 *
 * `message` takes the first unused cells in reading order before any filler is drawn;
 * an occurrence that reads along the message itself is the seller's own text.
 */
function fillGrid(
  placement: { placed: Placed[]; letters: string[] },
  settings: WordSearchSettings,
  targets: readonly Target[],
  weights: readonly number[],
  rng: Rng,
  message: string,
  open: readonly boolean[] | undefined,
  gaps: { lines: readonly number[][]; words: readonly string[] } | undefined,
): FillResult {
  const { rows, cols } = settings;
  const letters = placement.letters.slice();
  const fixed = letters.map((l) => l !== '');
  const owners: number[][] = letters.map(() => []);
  placement.placed.forEach((p, id) => p.cells.forEach((cell) => owners[cell].push(id)));
  const cellSets = placement.placed.map((p) => new Set(p.cells));
  const insidePlacement = (cells: number[]) =>
    owners[cells[0]].some((id) => cells.every((cell) => cellSets[id].has(cell)));
  const draw = () => rng.weightedPick(LETTERS, weights);

  const messageAt = new Map<number, number>();
  for (let i = 0, k = 0; k < message.length && i < letters.length; i++) {
    if (letters[i] !== '' || (open && !open[i])) continue;
    letters[i] = message[k]!;
    fixed[i] = true;
    messageAt.set(i, k++);
  }

  letters.forEach((l, i) => {
    if (l === '' && (!open || open[i])) letters[i] = draw();
  });

  for (let pass = 0; ; pass++) {
    const redraw = new Set<number>();
    const offenders = new Set<string>();
    const repeated: string[] = [];
    const found = (cells: number[], name: string) => {
      if (insidePlacement(cells) || withinMessage(cells.map((cell) => messageAt.get(cell)))) return;
      const free = cells.filter((cell) => !fixed[cell]);
      if (free.length === 0) repeated.push(name);
      free.forEach((cell) => redraw.add(cell));
      offenders.add(name);
    };
    for (const target of targets) {
      for (const { cells } of findInCells(letters, rows, cols, target.word)) found(cells, target.name);
    }
    if (gaps) for (const { cells } of findAcrossGaps(letters, gaps.lines, gaps.words, cols)) found(cells, 'a blocked word');
    if (repeated.length > 0) return { ok: false, repeated };
    if (redraw.size === 0) return { ok: true, letters };
    if (pass === REFILL_LIMIT) {
      throw new Error(
        `Could not fill the grid without spelling ${[...offenders].join(', ')} after ` +
          `${REFILL_LIMIT} refills. Try another seed, a larger grid or fewer words.`,
      );
    }
    for (const cell of redraw) letters[cell] = draw();
  }
}

function resolveGrid(options: WordSearchOptions): { rows: number; cols: number } {
  const rows = options.rows ?? options.size;
  const cols = options.cols ?? options.size;
  if (rows === undefined && cols === undefined) {
    throw new Error('Set the grid size, or both rows and cols.');
  }
  if (rows === undefined) throw new Error('Set rows (or size) as well as cols.');
  if (cols === undefined) throw new Error('Set cols (or size) as well as rows.');
  for (const [name, value] of [['rows', rows], ['cols', cols]] as const) {
    if (!Number.isInteger(value) || value < ENGINE_MIN_GRID_SIZE || value > MAX_GRID_SIZE) {
      throw new Error(
        `Grid ${name} must be a whole number from ${ENGINE_MIN_GRID_SIZE} to ${MAX_GRID_SIZE}, got ${value}.`,
      );
    }
  }
  return { rows, cols };
}

/** Deduplicated, in canonical `DIRECTIONS` order, so caller order never changes output. */
function resolveDirections(directions: readonly Direction[]): Direction[] {
  if (directions.length === 0) throw new Error('Choose at least one direction.');
  for (const d of directions) {
    if (!isDirection(d)) {
      throw new Error(`Unknown direction "${String(d)}". Use ${DIRECTIONS.join(', ')}.`);
    }
  }
  return DIRECTIONS.filter((d) => directions.includes(d));
}

function resolveFiller(filler: FillerMode | undefined): FillerMode {
  if (filler === undefined) return 'frequency';
  if (!FILLERS.includes(filler)) {
    throw new Error(`Unknown filler "${String(filler)}". Use "frequency" or "wordLetters".`);
  }
  return filler;
}

function resolveMaxAttempts(maxAttempts: number | undefined): number {
  if (maxAttempts === undefined) return DEFAULT_MAX_ATTEMPTS;
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1) {
    throw new Error(`maxAttempts must be a positive whole number, got ${maxAttempts}.`);
  }
  return maxAttempts;
}

/** Each tier uppercased and deduplicated (missing: empty); entries must be 2+ letters A–Z. */
export function resolveBlocklist(list: Partial<Blocklist>): { strict: string[]; gridOnly: string[] } {
  const tier = (entries: readonly string[] = []): string[] => {
    const out = new Set<string>();
    for (const entry of entries) {
      const word = entry.trim().toUpperCase();
      if (!/^[A-Z]{2,}$/.test(word)) {
        throw new Error(`Blocklist entry "${entry}" must be at least 2 letters A–Z.`);
      }
      out.add(word);
    }
    return [...out];
  };
  return { strict: tier(list.strict), gridOnly: tier(list.gridOnly) };
}
