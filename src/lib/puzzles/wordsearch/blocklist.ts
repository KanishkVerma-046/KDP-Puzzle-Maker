import { latestVersion, type VersionTable } from '../versions';

/**
 * Words that must never show up in a generated grid, in two tiers:
 *
 * - `strict`: never anywhere. A listed word that contains one (forwards) is rejected,
 *   and the grid is scanned for them in all 8 directions.
 * - `gridOnly`: short words that hide inside everyday words (ASS in GLASS, RAPE in
 *   GRAPE). Listed words may contain them. They are only checked in the finished grid,
 *   and flagged only when an occurrence is not wholly inside one placed word, so GLASS
 *   is fine but filler that spells ASS gets refilled.
 *
 * STARTING POINT ONLY: the project owner still has to review and extend these lists.
 * Entries are uppercase, A–Z only.
 *
 * VERSIONED: never edit a published version (it would change the grids existing seeds
 * produce). To extend a list, add `_V2` constants and a `BLOCKLISTS[2]` entry, keep V1,
 * and note it in CHANGELOG.md.
 */
export interface Blocklist {
  strict: readonly string[];
  gridOnly: readonly string[];
}

export const BLOCKLIST_STRICT_V1: readonly string[] = Object.freeze([
  // Profanity and sexual terms
  'ARSEHOLE',
  'ASSHOLE',
  'BASTARD',
  'BITCH',
  'BOLLOCKS',
  'BOOBS',
  'CUNT',
  'DILDO',
  'FUCK',
  'JIZZ',
  'PENIS',
  'PISS',
  'PORN',
  'SHIT',
  'SKANK',
  'SLUT',
  'TITS',
  'TWAT',
  'VAGINA',
  'WANK',
  'WHORE',
  // Slurs
  'BEANER',
  'CHINK',
  'DYKE',
  'FAG',
  'GOOK',
  'KIKE',
  'NIGGA',
  'NIGGER',
  'RETARD',
  'SPASTIC',
  'TRANNY',
  'WETBACK',
]);

/** Each with an everyday word it hides in, which is why it is grid-only. */
export const BLOCKLIST_GRID_ONLY_V1: readonly string[] = Object.freeze([
  'ANAL', // canal
  'ANUS', // Uranus
  'ARSE', // arsenal
  'ASS', // class
  'COCK', // peacock
  'COON', // raccoon
  'CRAP', // scrap
  'CUM', // document
  'DICK', // Dickens
  'HOMO', // homogeneous
  'HORNY', // thorny
  'JAP', // Japan
  'PAKI', // Pakistan
  'PRICK', // prickly
  'PUSSY', // pussycat
  'RAPE', // grape
  'RAPIST', // therapist
  'SEX', // Sussex
  'SHAG', // shaggy
  'SPIC', // spice
  'TIT', // title
  'TURD', // Saturday
]);

export const BLOCKLISTS: VersionTable<Blocklist> = Object.freeze({
  1: Object.freeze({ strict: BLOCKLIST_STRICT_V1, gridOnly: BLOCKLIST_GRID_ONLY_V1 }),
});

export const LATEST_BLOCKLIST_VERSION = latestVersion(BLOCKLISTS);

/** The latest lists (what `generateWordSearch` uses by default). */
export const BLOCKLIST_STRICT = BLOCKLISTS[LATEST_BLOCKLIST_VERSION].strict;
export const BLOCKLIST_GRID_ONLY = BLOCKLISTS[LATEST_BLOCKLIST_VERSION].gridOnly;
