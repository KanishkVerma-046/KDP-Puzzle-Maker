import { DIRECTIONS, type Direction } from './directions';
import type { FillerMode } from './types';

export type WordSearchDifficulty = 'easy' | 'medium' | 'hard';

export interface WordSearchPreset {
  directions: readonly Direction[];
  filler: FillerMode;
  /** Suggested square grid size range (inclusive). */
  size: { min: number; max: number };
  /** Suggested number of words (inclusive). */
  wordCount: { min: number; max: number };
}

/**
 * Easy reads only left-to-right and top-to-bottom; medium adds the two forward
 * diagonals; hard uses all 8 directions and a word-letter filler full of near-misses.
 */
export const wordSearchPresets: Readonly<Record<WordSearchDifficulty, WordSearchPreset>> = {
  easy: {
    directions: ['E', 'S'],
    filler: 'frequency',
    size: { min: 10, max: 15 },
    wordCount: { min: 8, max: 15 },
  },
  medium: {
    directions: ['E', 'S', 'SE', 'NE'],
    filler: 'frequency',
    size: { min: 12, max: 20 },
    wordCount: { min: 12, max: 20 },
  },
  hard: {
    directions: [...DIRECTIONS],
    filler: 'wordLetters',
    size: { min: 15, max: 25 },
    wordCount: { min: 15, max: 30 },
  },
};
