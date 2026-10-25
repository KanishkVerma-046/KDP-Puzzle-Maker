/**
 * Words that must never show up in a generated grid, read in any of the 8 directions.
 *
 * STARTING POINT ONLY: the project owner still has to review and extend this list.
 * Add entries in uppercase, A–Z only. A blocked word inside a listed word (e.g. one in
 * a seller's own word list) is rejected when the list is validated, so entries should
 * not be common parts of innocent words.
 *
 * Deliberately left out because they hide inside everyday words, and would reject
 * them (the "Scunthorpe problem"): ASS (class), COCK (peacock), DICK (Dickens),
 * CRAP (scrap), RAPE (grape), ANAL (canal), ANUS (Uranus), TIT (title), TURD
 * (Saturday), COON (raccoon), SPIC (spice), PAKI (Pakistan), JAP (Japan), HOMO
 * (homogeneous), PRICK (prickly), SHAG (shaggy), CUM (document), SEX (Sussex),
 * PUSSY (pussycat), HORNY (thorny), ARSE (arsenal), RAPIST (therapist).
 *
 * Changing this list can change the grid an existing seed produces (only where a
 * refill is triggered), so note list changes in the changelog.
 */
export const BLOCKLIST: readonly string[] = [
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
];
