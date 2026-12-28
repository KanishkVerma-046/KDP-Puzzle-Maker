/* The maker's built-in sample: our own words and clues. */
export const SAMPLE_TITLE = 'In the garden';
export const SAMPLE_ENTRIES: readonly (readonly [string, string])[] = [
  ['Seedling', 'A very young plant'],
  ['Trowel', 'Short hand tool for digging small holes'],
  ['Compost', 'Rotted scraps that feed the soil'],
  ['Hedge', 'A fence made of growing bushes'],
  ['Petal', 'One coloured piece of a flower'],
  ['Roots', 'They drink from the soil, out of sight'],
  ['Rake', 'It gathers fallen leaves'],
  ['Sprout', 'What a bean does first'],
  ['Blossom', 'Flowers on a fruit tree'],
  ['Earthworm', 'Wriggling digger that loosens the ground'],
  ['Orchard', 'Field planted with fruit trees'],
  ['Lavender', 'Purple herb that bees love'],
];
export const SAMPLE_TEXT = SAMPLE_ENTRIES.map(([word, clue]) => `${word}, ${clue}`).join('\n');
