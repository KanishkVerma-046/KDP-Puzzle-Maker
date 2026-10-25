// Word search engine: public API.
export { BLOCKLIST } from './blocklist';
export { DIRECTION_VECTORS, DIRECTIONS } from './directions';
export type { Direction } from './directions';
export { DEFAULT_MAX_ATTEMPTS, generateWordSearch, MAX_GRID_SIZE, MIN_GRID_SIZE } from './generate';
export { normalizeWord, normalizeWords } from './normalize';
export type { NormalizedWord } from './normalize';
export { wordSearchPresets } from './presets';
export type { WordSearchDifficulty, WordSearchPreset } from './presets';
export { findOccurrences } from './scan';
export type { Occurrence } from './scan';
export type {
  Cell,
  FillerMode,
  Placement,
  WordSearchOptions,
  WordSearchResult,
  WordSearchSettings,
} from './types';
export { verifyWordSearch } from './verify';
export type { WordSearchVerification } from './verify';
