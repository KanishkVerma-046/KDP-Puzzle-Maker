/**
 * The item label of puzzle `index` (from 0) of the section with id `sectionId`: 's2-p17',
 * or 's2-v1-p17' once the section has been given new puzzles (variant 1 and up).
 */
export const jobLabel = (sectionId: string, index: number, variant = 0): string => `${sectionId}${variant > 0 ? `-v${variant}` : ''}-p${index + 1}`;
