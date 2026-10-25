import { describe, expect, it } from 'vitest';
import { PATTERN, withHoles } from './__tests__/fixtures';
import { ratePuzzle } from './rate';
import { TECHNIQUES } from './techniques';

const ZERO = Object.fromEntries(TECHNIQUES.map((t) => [t.name, 0]));

describe('ratePuzzle()', () => {
  it('rates a solved grid as easy with nothing to do', () => {
    expect(ratePuzzle(PATTERN)).toEqual({
      difficulty: 'easy',
      score: 0,
      clueCount: 81,
      techniques: ZERO,
    });
  });

  it('rates a puzzle that needs only singles as easy, counting each step', () => {
    const rating = ratePuzzle(withHoles(PATTERN, [0, 1, 2, 3, 4, 5, 6, 7, 8]))!;
    expect(rating.difficulty).toBe('easy');
    expect(rating.clueCount).toBe(72);
    expect(rating.techniques.hiddenSingle + rating.techniques.nakedSingle).toBe(9);
    expect(rating.score).toBeGreaterThan(0);
  });

  it('weights harder techniques more, so more work scores higher', () => {
    const few = ratePuzzle(withHoles(PATTERN, [0, 1, 2]))!;
    const many = ratePuzzle(withHoles(PATTERN, [0, 1, 2, 3, 4, 5, 6, 7, 8]))!;
    expect(many.score).toBeGreaterThan(few.score);
  });

  it('returns null when logic alone cannot finish (ambiguous, empty or invalid)', () => {
    expect(ratePuzzle(new Array<number>(81).fill(0))).toBeNull();
    const ambiguous = withHoles(
      PATTERN,
      PATTERN.flatMap((v, i) => (v === 1 || v === 2 ? [i] : [])),
    );
    expect(ratePuzzle(ambiguous)).toBeNull();
    const conflict = PATTERN.slice();
    conflict[1] = conflict[0];
    expect(ratePuzzle(conflict)).toBeNull();
  });

  it('is deterministic', () => {
    const puzzle = withHoles(PATTERN, [0, 10, 20, 30, 40, 50, 60, 70, 80]);
    expect(ratePuzzle(puzzle)).toEqual(ratePuzzle(puzzle));
  });
});
