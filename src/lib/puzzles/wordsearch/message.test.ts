import { describe, expect, it } from 'vitest';
import { generateWordSearch, WordSearchFitError, WordSearchMessageError } from './generate';
import { messageCells, normalizeMessage } from './message';
import { verifyWordSearch } from './verify';
import type { WordSearchOptions } from './types';

const base: WordSearchOptions = { words: ['Tiger', 'Zebra', 'Camel', 'Otter'], size: 10, directions: ['E', 'S', 'SE', 'NE'], seed: 7 };
const read = (result: ReturnType<typeof generateWordSearch>) => messageCells(result).map(({ row, col }) => result.grid[row]![col]).join('');

describe('normalizeMessage', () => {
  it('keeps letters, shows blanks and punctuation', () => {
    expect(normalizeMessage('  Café, don’t  stop! ')).toEqual({ display: 'Café, don’t stop!', letters: 'CAFEDONTSTOP', blanks: ['____,', '___’_', '____!'], words: ['CAFE', 'DONT', 'STOP'] });
    expect(normalizeMessage('Straße ice-cream')).toMatchObject({ letters: 'STRASSEICECREAM', words: ['STRASSE', 'ICE', 'CREAM'], blanks: ['_______', '___-_____'] });
  });
  it.each(['', '   ', '!!!', 'Route 66', 'you & me', 'hi 😀', 'привет'])('refuses %j', (text) => {
    expect(() => normalizeMessage(text)).toThrow(/hidden message/i);
  });
});

describe('hidden message', () => {
  it('spells the message in the leftover cells, in reading order, with the words still there', () => {
    for (let seed = 0; seed < 100; seed++) {
      const result = generateWordSearch({ ...base, seed, message: 'Big cats are best!' });
      expect(read(result)).toBe('BIGCATSAREBEST');
      expect(result.settings.message).toBe('Big cats are best!');
      expect(verifyWordSearch(result)).toEqual({ ok: true, problems: [] });
      expect(generateWordSearch({ ...result.settings, seed })).toEqual(result);
    }
  });

  it('places the words as without a message, and draws nothing differently without one', () => {
    const plain = generateWordSearch(base);
    const result = generateWordSearch({ ...base, message: 'Hello there' });
    expect(result.placements).toEqual(plain.placements);
    expect(generateWordSearch({ ...base, message: undefined })).toEqual(plain);
    expect(generateWordSearch({ ...base, message: '   ' })).toEqual(plain);
    expect('message' in plain.settings).toBe(false);
  });

  it('fills every leftover cell exactly when the lengths match', () => {
    const plain = generateWordSearch(base);
    const free = 100 - new Set(plain.placements.flatMap((p) => p.cells.map((c) => c.row * 10 + c.col))).size;
    const message = 'QZXJ'.repeat(30).slice(0, free);
    const result = generateWordSearch({ ...base, message });
    expect(read(result)).toBe(message);
  });

  it('says how many letters are free when the message is too long', () => {
    let error: unknown;
    try {
      generateWordSearch({ ...base, message: 'A'.repeat(99) });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(WordSearchMessageError);
    expect(error).not.toBeInstanceOf(WordSearchFitError);
    expect((error as Error).message).toMatch(/^The hidden message has 99 letters, but this 10×10 grid leaves only \d+ cells free\.$/);
  });

  it('refuses a message with a strictly blocked word, and keeps the seller’s own harmless substrings', () => {
    const blocklist = { strict: ['BAD'], gridOnly: ['ASS'] };
    expect(() => generateWordSearch({ ...base, blocklist, message: 'a bad day' })).toThrow(/hidden message/i);
    const result = generateWordSearch({ ...base, blocklist, message: 'go to class' });
    expect(read(result)).toBe('GOTOCLASS');
    expect(verifyWordSearch(result, blocklist).ok).toBe(true);
  });

  it('allows a listed word inside the message, and warns', () => {
    const result = generateWordSearch({ ...base, message: 'Tiger time' });
    expect(read(result)).toBe('TIGERTIME');
    expect(result.warnings).toContainEqual(expect.stringContaining('"Tiger" also reads inside the hidden message'));
    expect(verifyWordSearch(result).ok).toBe(true);
  });

  it('verify notices a broken message', () => {
    const result = generateWordSearch({ ...base, message: 'Hello' });
    const [first] = messageCells(result);
    result.grid[first!.row]![first!.col] = 'Z';
    expect(verifyWordSearch(result).problems.join()).toContain('hidden message');
  });
});
