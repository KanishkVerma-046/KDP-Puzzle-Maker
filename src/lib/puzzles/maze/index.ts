// Maze engine: public API.
export {
  generateMaze,
  MAX_MAZE_SIZE,
  MAZE_ALGORITHMS,
  MAZE_ENDPOINTS,
  MAZE_OUTPUT_VERSION,
  MIN_MAZE_SIZE,
} from './generate';
export { mazeGrid, OPPOSITE as MAZE_OPPOSITE, WALL as MAZE_WALL } from './grid';
export type { Link as MazeLink, MazeGrid } from './grid';
export { kidsMazeSizes, MAZE_MIN_CELL_IN, mazePresetFor, mazePresets } from './presets';
export type { MazeAudience, MazeDifficulty, MazePreset } from './presets';
export { toWallSegments } from './segments';
export type { WallSegment } from './segments';
export type {
  MazeAlgorithm,
  MazeCellStyle,
  MazeEndpoints,
  MazeMetrics,
  MazeOpening,
  MazeOptions,
  MazeResult,
  MazeSettings,
  Side as MazeSide,
} from './types';
export { verifyMaze } from './verify';
export type { MazeVerification } from './verify';
