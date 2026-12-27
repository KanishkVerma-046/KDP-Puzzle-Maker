// Word search engine: public API.
export {
  BLOCKLIST_GRID_ONLY,
  BLOCKLIST_GRID_ONLY_V1,
  BLOCKLIST_GRID_ONLY_V2,
  BLOCKLIST_STRICT,
  BLOCKLIST_STRICT_V1,
  BLOCKLIST_STRICT_V2,
  BLOCKLISTS,
  LATEST_BLOCKLIST_VERSION,
} from './blocklist';
export type { Blocklist } from './blocklist';
export { DIRECTION_VECTORS, DIRECTIONS } from './directions';
export type { Direction } from './directions';
export {
  ENGLISH_FREQUENCY_V1,
  LATEST_LETTER_FREQUENCY_VERSION,
  LETTER_FREQUENCIES,
} from './filler';
export {
  DEFAULT_MAX_ATTEMPTS,
  generateWordSearch,
  MAX_GRID_SIZE,
  ENGINE_MIN_GRID_SIZE,
  MIN_GRID_SIZE,
  WORD_SEARCH_OUTPUT_VERSION,
  WordSearchFillError,
  WordSearchFitError,
  WordSearchMessageError,
} from './generate';
export { messageCells, normalizeMessage } from './message';
export type { NormalizedMessage } from './message';
export { normalizeWord, normalizeWords } from './normalize';
export type { NormalizedWord } from './normalize';
export { wordSearchPresets } from './presets';
export type { WordSearchDifficulty, WordSearchPreset } from './presets';
export { findOccurrences } from './scan';
export { longestRun, SHAPE_IDS, SHAPE_MIN_SIZE, SHAPE_NAMES, shapeCells, shapeMask } from './shapes';
export type { ShapeId } from './shapes';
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
