import { createRng, type Rng } from '../rng';
import { dealWords } from '../scramble/deal';
import { normalizeWord } from '../wordsearch/normalize';
import { CROSSWORD_LIMITS, MAX_CROSSWORD_LETTERS, MAX_CROSSWORD_SIDE } from './limits';
import { numberEntries } from './numbering';
import type { CrosswordDirection, CrosswordOptions, CrosswordResult, CrosswordWord } from './types';

export const CROSSWORD_OUTPUT_VERSION = 1;

/** Grids tried (the bound on the work), and how many are compared once one holds every word. */
const ATTEMPTS = 60;
const ENOUGH = 16;

export class CrosswordError extends Error {
  override name = 'CrosswordError';
}

interface Placed extends CrosswordWord {
  row: number;
  col: number;
  direction: CrosswordDirection;
}

interface Attempt {
  placed: Placed[];
  unplaced: CrosswordWord[];
  side: number;
  area: number;
  crossings: number;
}

/** Room for a grid of MAX_CROSSWORD_SIDE growing either way from the first word, and an empty rim. */
const SPAN = MAX_CROSSWORD_SIDE * 2 + 3;
const BIT = { across: 1, down: 2 } as const;

/** One grid: words in this order, each at the best crossing of those already there. */
function build(words: readonly CrosswordWord[], first: CrosswordDirection, rng: Rng): Attempt {
  const letters = new Array<string>(SPAN * SPAN).fill('');
  const used = new Uint8Array(SPAN * SPAN);
  const where = new Map<string, number[]>();
  const placed: Placed[] = [];
  let top = SPAN;
  let left = SPAN;
  let bottom = 0;
  let right = 0;
  let crossings = 0;
  const step = (direction: CrosswordDirection) => (direction === 'across' ? 1 : SPAN);

  const put = (word: CrosswordWord, row: number, col: number, direction: CrosswordDirection) => {
    const d = step(direction);
    [...word.word].forEach((letter, i) => {
      const cell = row * SPAN + col + i * d;
      if (!letters[cell]) {
        letters[cell] = letter;
        const cells = where.get(letter);
        if (cells) cells.push(cell);
        else where.set(letter, [cell]);
      }
      used[cell]! |= BIT[direction];
    });
    const length = word.word.length - 1;
    top = Math.min(top, row);
    left = Math.min(left, col);
    bottom = Math.max(bottom, row + (direction === 'down' ? length : 0));
    right = Math.max(right, col + (direction === 'across' ? length : 0));
    placed.push({ ...word, row, col, direction });
  };

  /** The words it would cross there, or 0 when it can't go there. */
  const fits = (word: string, start: number, direction: CrosswordDirection): number => {
    const d = step(direction);
    const sideways = direction === 'across' ? SPAN : 1;
    if (letters[start - d] || letters[start + d * word.length]) return 0;
    let crossed = 0;
    for (let i = 0; i < word.length; i++) {
      const cell = start + i * d;
      const there = letters[cell];
      if (there) {
        if (there !== word[i] || used[cell]! & BIT[direction]) return 0;
        crossed++;
      } else if (letters[cell - sideways] || letters[cell + sideways]) return 0;
    }
    return crossed;
  };

  const tryWord = (word: CrosswordWord): boolean => {
    const length = word.word.length;
    let best: { row: number; col: number; direction: CrosswordDirection; crossed: number } | null = null;
    let bestScore = Infinity;
    let ties = 0;
    for (let i = 0; i < length; i++) {
      for (const cell of where.get(word.word[i]!) ?? []) {
        if (used[cell] === 3) continue;
        const direction: CrosswordDirection = used[cell] === BIT.across ? 'down' : 'across';
        const start = cell - i * step(direction);
        const row = Math.floor(start / SPAN);
        const col = start - row * SPAN;
        const endRow = row + (direction === 'down' ? length - 1 : 0);
        const endCol = col + (direction === 'across' ? length - 1 : 0);
        const height = Math.max(bottom, endRow) - Math.min(top, row) + 1;
        const width = Math.max(right, endCol) - Math.min(left, col) + 1;
        if (height > MAX_CROSSWORD_SIDE || width > MAX_CROSSWORD_SIDE) continue;
        const crossed = fits(word.word, start, direction);
        if (!crossed) continue;
        // More crossings first, then the squarest, smallest grid.
        const score = -crossed * 1e6 + Math.max(height, width) * 1e3 + height * width;
        if (score > bestScore) continue;
        ties = score === bestScore ? ties + 1 : 1;
        bestScore = score;
        if (ties === 1 || rng.int(1, ties) === 1) best = { row, col, direction, crossed };
      }
    }
    if (!best) return false;
    crossings += best.crossed;
    put(word, best.row, best.col, best.direction);
    return true;
  };

  const middle = MAX_CROSSWORD_SIDE + 1;
  const [head, ...rest] = words;
  const offset = Math.floor(head!.word.length / 2);
  put(head!, middle - (first === 'down' ? offset : 0), middle - (first === 'across' ? offset : 0), first);
  // A word with nowhere to go may have somewhere once others are in.
  let waiting = rest;
  for (let size = -1; waiting.length !== size; ) {
    size = waiting.length;
    waiting = waiting.filter((word) => !tryWord(word));
  }
  const height = bottom - top + 1;
  const width = right - left + 1;
  return {
    placed: placed.map((p) => ({ ...p, row: p.row - top, col: p.col - left })),
    unplaced: waiting,
    side: Math.max(height, width),
    area: height * width,
    crossings,
  };
}

const better = (a: Attempt, b: Attempt): boolean =>
  (b.unplaced.length - a.unplaced.length || b.side - a.side || b.area - a.area || a.crossings - b.crossings) > 0;

function prepare(words: readonly string[]): CrosswordWord[] {
  if (words.length === 0 || words.length > CROSSWORD_LIMITS.maxList) throw new CrosswordError(`A crossword takes 1 to ${CROSSWORD_LIMITS.maxList} words.`);
  const seen = new Set<string>();
  return words.map((typed) => {
    let entry: CrosswordWord;
    try {
      const { word, display } = normalizeWord(typed);
      entry = { word, display };
    } catch (error) {
      throw new CrosswordError((error as Error).message);
    }
    if (entry.word.length > MAX_CROSSWORD_LETTERS) throw new CrosswordError(`“${entry.display}” is longer than ${MAX_CROSSWORD_LETTERS} letters.`);
    if (seen.has(entry.word)) throw new CrosswordError(`“${entry.display}” is in the list twice.`);
    seen.add(entry.word);
    return entry;
  });
}

/**
 * A criss-cross crossword from a word list: every word crosses at least one other, and no
 * letters touch except along a word. Words with no such place are listed in `unplaced`.
 * Clues never reach the engine: they belong to words by name.
 */
export function generateCrossword({ words, count, deck, seed }: CrosswordOptions): CrosswordResult {
  const list = prepare(words);
  const wanted = Math.min(count ?? list.length, list.length);
  if (wanted < 1 || wanted > CROSSWORD_LIMITS.maxWords) throw new CrosswordError(`A crossword holds at most ${CROSSWORD_LIMITS.maxWords} words.`);
  const rng = createRng(seed);
  const chosen = deck ? dealWords(list, wanted, deck.seed, deck.index) : wanted === list.length ? list : rng.fork('words').shuffle(list).slice(0, wanted);

  let best: Attempt | null = null;
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const draw = rng.fork(`grid-${attempt}`);
    // Mostly longest first, loosely; every third grid in any order, so no word always starts it.
    const jitter = attempt % 3 === 2 ? 100 : attempt === 0 ? 0 : 4;
    const order = chosen
      .map((word) => ({ word, key: word.word.length + draw.next() * jitter }))
      .sort((a, b) => b.key - a.key)
      .map((o) => o.word);
    const made = build(order, attempt % 2 ? 'down' : 'across', draw);
    if (!best || better(made, best)) best = made;
    if (attempt + 1 >= ENOUGH && best.unplaced.length === 0) break;
  }
  const { placed, unplaced } = best!;
  const entries = numberEntries(placed);
  const height = Math.max(...entries.map((e) => e.row + (e.direction === 'down' ? e.word.length : 1)));
  const width = Math.max(...entries.map((e) => e.col + (e.direction === 'across' ? e.word.length : 1)));
  return { rows: gridRows(height, width, entries), entries, unplaced, seed, outputVersion: CROSSWORD_OUTPUT_VERSION };
}

export function gridRows(height: number, width: number, entries: readonly Placed[]): string[] {
  const grid = Array.from({ length: height }, () => Array.from({ length: width }, () => '.'));
  for (const { row, col, direction, word } of entries) {
    [...word].forEach((letter, i) => (grid[direction === 'across' ? row : row + i]![direction === 'across' ? col + i : col] = letter));
  }
  return grid.map((cells) => cells.join(''));
}
