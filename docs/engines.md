# Puzzle engines

Reference for `src/lib/puzzles` (pure TypeScript, no DOM, runs in Web Workers, later
the MIT npm package). Everything is exported from `@lib/puzzles` (`index.ts`).

## Shared conventions

- Engines are pure functions `generateX({ ...options, seed })` returning plain,
  serializable data: `{ ..., seed, settings, outputVersion }`. Regenerate with
  `generateX({ ...result.settings, seed: result.seed })`.
- All randomness comes from `createRng` / `fork`. Never `Math.random` in `src/lib`
  (`src/lib/math-random-guard.test.ts` fails the build).
- Throw clear errors on impossible input, naming the bad value.
- Each engine has `verifyX(result)` → `{ ok, problems }`, run by the book builder before
  export. It never throws.
- Tests: colocated `*.test.ts`. Helpers in `src/lib/puzzles/__tests__/helpers.ts`:
  `forEachSeed(n, fn)` (seed in failure message), `expectDeterministic(generate, seed)`.
  Golden values (fixed seed → exact output) are never edited to make a test pass.

### Output versioning

- Every result has `outputVersion`, a small integer per engine (starting at 1), exported
  as `<ENGINE>_OUTPUT_VERSION` (e.g. `WORD_SEARCH_OUTPUT_VERSION`).
- Data that affects output (blocklists, letter weights) is kept as versioned constants
  (`BLOCKLIST_STRICT_V1`, …) in a `VersionTable` (`src/lib/puzzles/versions.ts`). Extending
  data means adding V2 and keeping V1. `generate` uses the latest by default, or the
  version passed in options, and records it in `settings`, so settings regenerate
  identically.
- Algorithm changes that alter output bump `outputVersion` and get a `CHANGELOG.md`
  entry. Old algorithms are not kept; the book builder will warn when a saved preset's
  version differs.

## RNG (`rng.ts`)

`createRng(seed: number | string)` → `{ seed, next, int(min, max), bool(p), pick,
shuffle (copy), weightedPick(items, weights), fork(label) }`. Also `hashString`,
`seedToUint32`.

- mulberry32 (uint32 state). String seeds: low 32 bits of cyrb53 (`h1`), over UTF-16
  code units. Number seeds must be finite integers, taken mod 2^32 (-1 → 4294967295).
- `int()` uses rejection sampling on raw uint32 (unbiased); range ≤ 2^32 values.
- `fork(label)` = `createRng(cyrb53_32(label, parentSeed))`: depends only on the parent's
  seed and label, never advances the parent, ignores how far the parent has advanced.
  Always fork per puzzle (`rng.fork('puzzle-17')`) so one puzzle's draws never shift
  another's.

## Word search (`wordsearch/`)

```ts
generateWordSearch({
  words, size | rows + cols (10–25), directions, seed,
  allowOverlap? = true, filler? = 'frequency' | 'wordLetters', maxAttempts? = 50000,
  blocklist?: { strict?, gridOnly? },   // custom lists; replaces the built-in ones
  blocklistVersion?, letterFrequencyVersion?,   // default: latest
}) → {
  grid: string[][], placements: [{ word, display, start, direction, cells }],
  warnings, seed, settings, outputVersion,
}
```

- `verifyWordSearch(result, blocklist?)` → `{ ok, problems }`; the blocklist defaults to
  the one the puzzle was made with (custom in settings, else its `blocklistVersion`).
- Also: `wordSearchPresets` (easy/medium/hard), `findOccurrences(grid, word)`,
  `normalizeWord(s)`, `normalizeWords(list)`, `BLOCKLISTS`, `BLOCKLIST_STRICT(_V1)`,
  `BLOCKLIST_GRID_ONLY(_V1)`, `LETTER_FREQUENCIES`, `ENGLISH_FREQUENCY_V1`.

Decisions:

- 8 directions (rows grow down), canonical `DIRECTIONS` order. Presets: easy E,S; medium
  +SE,NE; hard all 8 + `wordLetters` filler (50% English, 50% word letters).
- Overlap on by default, but only for crossing words, never along one line. Placement:
  longest first, DFS + backtracking, `maxAttempts` fit checks per round, 3 rounds from
  `fork('place-N')`; fill from `fork('fill-N')`.
- Normalizing: strip spaces, hyphens, apostrophes; fold accents (NFD, drop combining
  marks, then ß→SS, Æ→AE, Œ→OE, Ø→O, Ł→L); uppercase. The display form is kept
  ("Café"), the grid form is CAFE, and a warning tells the seller. Anything still not
  A–Z (digits, symbols, other scripts) throws. Min 3 letters; duplicates throw.
- Two-tier blocklist (owner review pending). `strict`: a listed word containing one
  (forwards) throws; scanned in the grid. `gridOnly`: Scunthorpe-prone short words
  (ASS, COCK, RAPE, …), only scanned in the grid. Either tier is allowed in the grid only
  wholly inside one placement.
- Cleanup scans listed + blocked words in 8 directions. A listed word wholly inside one
  placement is allowed (CAT in CATS: warned). Anything else gets just its filler cells
  redrawn, max 100 passes, then throw; one made only of placed letters restarts
  placement. The golden test uses an empty custom blocklist, so new blocklist versions
  cannot change it.
