import { createRng, generateWordSearch, normalizeWord, wordSearchPresets, type WordSearchDifficulty } from '@lib/puzzles';

/** Display forms with spaces and an accent, so the word bank shows them as given. */
export const WORD_POOL = [
  'Badger', 'Beaver', 'Bison', 'Camel', 'Cheetah', 'Cobra', 'Coyote', 'Crane', 'Dingo', 'Dolphin',
  'Donkey', 'Eagle', 'Falcon', 'Ferret', 'Gecko', 'Gerbil', 'Giraffe', 'Gorilla', 'Hamster', 'Heron',
  'Hyena', 'Iguana', 'Jaguar', 'Koala', 'Lemur', 'Leopard', 'Llama', 'Lobster', 'Lynx', 'Macaw',
  'Meerkat', 'Moose', 'Narwhal', 'Ocelot', 'Otter', 'Panther', 'Pelican', 'Penguin', 'Polar Bear', 'Puffin',
  'Rabbit', 'Raccoon', 'Salmon', 'Sea Lion', 'Squirrel', 'Tortoise', 'Toucan', 'Walrus', 'Wombat', 'Zebra',
  'Pâté', 'Yak', 'Emu', 'Rhinoceros', 'Hippopotamus', 'Chimpanzee',
];

/** A word search from the pool: `count` words that fit `size`, chosen by a seeded shuffle. */
export function sampleWordSearch({
  seed,
  size,
  difficulty = 'medium',
  count,
}: {
  seed: number;
  size: number;
  difficulty?: WordSearchDifficulty;
  count?: number;
}) {
  const preset = wordSearchPresets[difficulty];
  const fits = WORD_POOL.filter((w) => normalizeWord(w).word.length <= size);
  const words = createRng(seed).shuffle(fits).slice(0, count ?? preset.wordCount.max);
  return generateWordSearch({ words, size, directions: preset.directions, filler: preset.filler, seed });
}
