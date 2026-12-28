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
  outputVersion values freeze at the first public launch; before that, golden tests may
  be updated for intended changes.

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
- The freeze at launch also covers the site's printable sets (`src/content/printables`,
  T19): their PDFs are downloads at stable URLs, so the puzzles each set's fixed seed makes
  are golden (`src/lib/printables/printables.test.ts`, a fingerprint per set). After launch,
  an engine or word list change that alters one needs a new set id (a new URL), never a new
  puzzle behind an old one.

## RNG (`rng.ts`)

`createRng(seed: number | string)` → `{ seed, next, int(min, max), bool(p), pick,
shuffle (copy), weightedPick(items, weights), fork(label) }`. Also `hashString`,
`seedToUint32`, `deriveSeed(parentSeed, label)`.

- mulberry32 (uint32 state). String seeds: low 32 bits of cyrb53 (`h1`), over UTF-16
  code units. Number seeds must be finite integers, taken mod 2^32 (-1 → 4294967295).
- `int()` uses rejection sampling on raw uint32 (unbiased); range ≤ 2^32 values.
- `fork(label)` = `createRng(cyrb53_32(label, parentSeed))`: depends only on the parent's
  seed and label, never advances the parent, ignores how far the parent has advanced.
  Always fork per puzzle (`rng.fork('puzzle-17')`) so one puzzle's draws never shift
  another's.
- `deriveSeed(s, label)` = the seed of `createRng(s).fork(label)` (a uint32), so
  `createRng(deriveSeed(s, label))` gives exactly the fork's sequence (tested). Book
  items are seeded with `deriveSeed(bookSeed, label)`; `fork` is defined through it.

## Word search (`wordsearch/`)

```ts
generateWordSearch({
  words, wordCount?,   // wordCount: use that many of words (a pool), chosen by the seed
  fallbackWordCounts?, // if they can't all be placed, try these counts of the words that fit
  size | rows + cols (8–25; the makers offer 10–25), directions, seed,
  allowOverlap? = true, filler? = 'frequency' | 'wordLetters', maxAttempts? = 50000,
  blocklist?: { strict?, gridOnly? },   // custom lists; replaces the built-in ones
  message?,            // hidden message the unused cells spell (R16)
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
- Word pool (`wordCount`, for the book builder): the whole pool is normalized and
  checked first, then `wordCount` words are chosen with `fork('words')` (a shuffle of
  the indices) and kept in pool order. The fork leaves the main sequence alone, so the
  grid equals the one the chosen words alone give, and `settings.words` (the chosen
  words, no `wordCount`) regenerates it. Throws when the pool is shorter than the count.
  No output change for existing options, so no version bump.
- `fallbackWordCounts` (F-020, theme lists in the maker): on `WordSearchFitError` (a word too
  long, or no room) each count is tried in turn, taken as `wordCount` takes it from the words
  short enough for the grid. A list that can be placed is unaffected, and `settings.words`
  regenerates the result, so no version bump. The maker's counts are `THEME_WORD_COUNTS`
  (`lib/tools/wordsearch.ts`), only those whose longest words the page's word bank holds.
- Normalizing: strip spaces, hyphens, apostrophes; fold accents (NFD, drop combining
  marks, then ß→SS, Æ→AE, Œ→OE, Ø→O, Ł→L); uppercase. The display form is kept
  ("Café"), the grid form is CAFE, and a warning tells the seller. Anything still not
  A–Z (digits, symbols, other scripts) throws. Min 3 letters; duplicates throw.
- Hidden message (R16, `message.ts`): after placement the first unused cells in reading
  order take the message's letters (spaces and punctuation take none, accents fold, digits and
  symbols throw), later unused cells take filler. Without `message` nothing differs: same RNG
  draws, same `settings`, so no version bump. A round that leaves too few unused cells is
  retried; if all do, `WordSearchMessageError` says how many were free. A message that spells a
  blocked word is refused (`blockedMessageProblem`: the letters joined without spaces, both
  directions, either tier; only a hit inside one typed word that isn't a strict word read
  forwards passes, as for listed words). Readings along consecutive message letters, either
  way, are then left alone (a listed word there warns); every other hit is refilled or replaced
  as usual. `messageCells(result)` gives the cells; `verifyWordSearch` checks them.
- `shape` (R18, `shapes.ts`): letters only in the shape's cells of a square grid of at least
  `SHAPE_MIN_SIZE`; other cells of `grid` are ''. Words stay in unbroken straight runs of the
  shape (`longestRun` is the longest one that fits); filler and message take only its cells.
  Blocked words are also read along lines that jump a gap (`gappedLines`, `findAcrossGaps`).
  Without `shape` the engine draws exactly what it drew (no outputVersion change).
- Two-tier blocklist (owner review pending). `strict`: a listed word containing one
  (forwards) throws; scanned in the grid. `gridOnly`: Scunthorpe-prone short words
  (ASS, COCK, RAPE, …), only scanned in the grid. Either tier is allowed in the grid only
  wholly inside one placement. Version 2 (F-015) adds slurs, sexual words and disguised
  profanity; version 1 is still selectable (`blocklistVersion: 1`).
- Cleanup scans listed + blocked words in 8 directions. A listed word wholly inside one
  placement is allowed (CAT in CATS: warned). Anything else gets just its filler cells
  redrawn, max 100 passes, then throw; one made only of placed letters restarts
  placement. After 3 rounds it throws `WordSearchFillError`, which `runJob` retries from
  `deriveSeed(seed, 'repeat-N')` (up to `REPEAT_TRIES`); fit and input errors stand. The golden test uses an empty custom blocklist, so new blocklist versions
  cannot change it.

## Sudoku (`sudoku/`)

```ts
generateSudoku({
  difficulty: 'easy' | 'medium' | 'hard' | 'expert', seed,
  size? = 9 | 6 | 4,                          // 6 and 4: easy or medium only (T20b)
  deck?: { seed, index },                     // 4 × 4 only: the solution from a deck place
  symmetry? = 'rotational' | 'none', maxAttempts? = 5000,
}) → {
  puzzle: number[size²], solution: number[size²],   // row-major, 0 = empty
  rating: { difficulty, score, clueCount, techniques: Record<Technique, number> },
  seed, settings: { difficulty, symmetry, maxAttempts }, outputVersion, attempts,
}
```

- `solveSudoku(puzzle)` → solution (answer keys); throws on 0 or 2+ solutions.
- `countSolutions(puzzle, limit = 2)` → 0 (conflicting/unsolvable), 1, or up to `limit`.
- `ratePuzzle(puzzle)` → rating, or null if the techniques below cannot finish it.
- `verifySudoku(result)` → `{ ok, problems }`: valid full solution, givens match it,
  exactly one solution, re-rating equals the stored rating, band = requested
  difficulty, clue count ≥ `MIN_CLUES`, givens symmetric if requested.
- `sudokuToString(grid)` / `sudokuFromString(s)`: 81 characters, '.' (or '0' when
  reading) for empty, whitespace ignored. Also `SUDOKU_TECHNIQUES` (name, band, weight;
  in the leaf module `bands.ts` with `DIFFICULTIES`, so pages can show them without the
  solver),
  `SUDOKU_DIFFICULTIES`, `MIN_CLUES`, `geometry(size)`, `SUDOKU_9X9`.
- Size: every function takes the layout from one `SudokuSize { boxRows, boxCols }`
  (`geometry.ts`, digits = boxRows × boxCols, ≤ 16, bitmask candidates). `SUDOKU_BOXES`
  (leaf `bands.ts`) maps the grid sides: 9 → 3 × 3, 6 → 2 × 3 (2 rows by 3 columns),
  4 → 2 × 2. 16 × 16 stays unbuilt. `countSolutions`, `solveSudoku`, `ratePuzzle`,
  `sudokuToString` take the size; `verifySudoku` reads it from `settings.size`.

### Small grids: 6 × 6 and 4 × 4 (T20b)

- Settings carry `size` only for 6 and 4 (and `deck` when given), so 9 × 9 results are
  exactly as before. `sudokuDifficultiesFor(size)`: all four levels for 9, easy and medium
  for the small grids (`SMALL_DIFFICULTIES`).
- Both levels are solvable with naked and hidden singles alone; `rate` returns null for a
  small puzzle that needs more. On grids this small a single is nearly always open, so the
  score is about the empty cells plus 3 (measured over 3000 seeds: a 4 × 4 scores exactly
  empties + 3; a 6 × 6 rarely more). Clue count sets the level and the score bounds hold
  each level to it (`SMALL_SUDOKU_LEVELS`):

  | Size | Easy | Medium |
  |---|---|---|
  | 4 × 4 | 8–10 givens, score ≤ 11 | 6–7 givens, score ≥ 12 |
  | 6 × 6 | 18–22 givens, score ≤ 22 | 12–15 givens, score ≥ 24 |

  `smallLevel` rates easy with at least easy's `minClues` and at most its `maxScore`, else
  medium. Rotational symmetry removes cells in pairs and even sides have no centre, so its
  counts are even: measured over 320 seeds, 4 × 4 easy 8 or 10 (204/116), medium always 6;
  6 × 6 easy 18/20/22 (125/121/74), medium 12/14 (131/189). Symmetry 'none' reaches the odd
  counts. About 0.5 ms a puzzle.
- Generation (`generateSmall`): per attempt, fill a grid (or take the deck's), draw a clue
  target from the level's range, remove pairs while the puzzle stays unique and
  singles-solvable, never below the range; accept when the rating's level and numbers fit
  the rule (`withinSmallLevel`).
- The 4 × 4 deck (`deck.ts`): there are only 288 full 4 × 4 grids (`FOUR_BY_FOUR_GRID_COUNT`),
  so 100 random ones would repeat about 15. `deckGrid({ seed, index })` takes place
  `index` of every grid shuffled by `seed` (index 288 starts over), so a job's 4 × 4 items
  share a deck seed and take indexes 0, 1, 2…: up to 288 different solutions, each item still
  made on its own (the makers cache items one by one). Deck seeds: maker `deck-<seed>`,
  builder `<bookSeed>/<sectionId>/v<variant>` (`sudokuDeckSeed`), printables `<set id>/deck`.
- No repeats in a job (`run-job.ts`, `makeItem`): a sudoku whose givens repeat an earlier
  one in the job, or whose solution does when it isn't a deck's, is made again from
  `deriveSeed(seed, 'repeat-N')` (up to `REPEAT_TRIES`, 30); a repeated solution is kept when
  no fresh one turns up, a repeated puzzle never. The item event carries the seed used.
  Measured: 60 random 4 × 4 items get 60 different solutions; a 100-puzzle 4 × 4 book
  section gets 100 different puzzles on 100 different solution grids.
- Goldens per size and level in `small.test.ts` (and one deck puzzle); 320 seeds per size
  and level checked for uniqueness, singles only, the clue range, symmetry.

### Technique bands

The rater solves like a person: each step takes the easiest technique that makes
progress (one placement or one set of eliminations), in this order. Difficulty is the
band of the hardest technique used.

| Band | Techniques (score weight per step) |
|---|---|
| Easy | hidden single (1), naked single (2) |
| Medium | pointing pair/triple (6), box-line reduction (6), naked pair (8), hidden pair (10) |
| Hard | naked triple (15), hidden triple (18), X-wing (20), skyscraper (22), 2-string kite (22) |
| Expert | swordfish (30), XY-wing (30), XYZ-wing (35) |

`score` = Σ step weight + a scarcity bonus per step (3 if no single move was open,
2 if one, 1 if two, 0 if three or more), so puzzles also sort by how often the solver
had a single way forward. Use it to order puzzles within a band. Every placement is a
step, so fewer clues means a higher score: easy puzzles score ~44 at 40 clues and ~50 at
34.

Decisions:

- Generation per attempt (`fork('attempt-N')`): fill a full grid by randomized
  backtracking (reading order, shuffled digits); shuffle removal groups (180° pairs,
  centre alone, or single cells with `symmetry: 'none'`); remove each group, keeping it
  only if `countSolutions` stays 1 and the puzzle is still solvable with techniques up
  to the target band, never below `MIN_CLUES` (easy 34, medium 28, hard/expert 17).
  Then rate; accept if the band equals the target, else next attempt.
- Easy clue spread: each easy attempt draws a clue target from `EASY_CLUE_RANGE` (34–40)
  after the removal shuffle and stops removing once at or below it. A symmetric pair may
  land one below the target (pairs keep the parity), never below 34. Measured over 1000
  seeds: every count 34–40 occurs (90–202 each), so books can run easiest to hardest.
- Skyscraper and 2-string kite share one helper (`twoLinks`): two conjugate pairs
  joined where one end of each sees the other; whichever far end holds the digit, cells
  seeing both far ends lose it. Skyscraper: two row (or column) pairs joined in a
  column (row), far ends not in one line (that is an X-wing). Kite: a row pair and a
  column pair joined in a box. No uniqueness-based techniques (unique rectangles).
- The band ceiling during removal means puzzles never need guessing or techniques
  beyond expert, and easy/medium never overshoot. It also guarantees uniqueness on its
  own (a full logical solve proves it), so the `countSolutions` check is a second guard.
- Measured (rotational, bulk test): easy 1 attempt / ~1 ms, medium ~11 / ~15 ms, hard
  ~13 / ~20 ms, expert ~17 / ~30 ms. Before skyscraper and kite joined Hard it needed
  ~194 attempts (~0.3 s): puzzles stuck after the medium techniques usually needed an
  expert one. `maxAttempts` defaults to 5000.
- `attempts` (which attempt succeeded) is in the result for progress reporting and
  tuning; it is deterministic.
- Hidden singles and the scarcity scan use allocation-free once/twice bitmasks per unit
  (5× faster rating than per-digit position arrays).
- Golden test: one fixed seed per difficulty → exact puzzle string.

## Maze (`maze/`)

```ts
generateMaze({
  cols, rows,                              // 2–100 each
  algorithm: 'backtracker' | 'wilson' | 'prim', seed,
  endpoints? = 'corners' | 'farthest',
}) → {
  cols, rows, cells: number[],             // row-major wall bitmask: N=1, E=2, S=4, W=8
  start, end,                              // cell indexes
  openings: [{ cell, side }, { cell, side }],   // entrance, exit (already open in cells)
  solutionPath: number[],                  // cells from start to end (BFS)
  metrics: { solutionLength, deadEnds, turns, junctions, score },
  seed, settings: { cols, rows, algorithm, endpoints }, outputVersion,
}
```

- `shape` (R19, `maze/shape.ts`): only the squares of `mazeMask(shape, cols, rows)` (the word
  search geometry stretched to the grid, joined through cell sides) are carved; cells outside
  hold 0, so `toWallSegments` draws the outline. Sizes under `MAZE_SHAPE_MIN` or with one side
  over 1.5 times the other are refused. Start (top row) and Finish are on the outline where it
  meets the edge of the grid, so the markers keep their places. `settings.shape` is absent for
  a rectangle, which draws the same RNG numbers as before (no outputVersion change).
- `cellStyle: 'hex'` (R20): a rectangular field of pointy-topped hexagons (`hexGrid`: odd rows
  half a cell right; sides NE, E, SE, SW, W, NW; wall bits NE = 16, E = 2, SE = 32, SW = 64,
  W = 8, NW = 128), carved by the same algorithms. Openings keep `side` as the way they face
  and add `face`, the hexagon side. Start is cell 0 (`face: 'NW'`); Finish is the last cell
  (`'SE'`) or the farthest `hexOnEdge` cell. `toHexWallSegments` gives one line per standing
  side, in cell widths. Not with `shape`. `settings.cellStyle` is absent for squares, which draw
  the same RNG numbers as before (no outputVersion change).
- `cellStyle: 'circle'` (R21, `maze/circle.ts`): a centre cell of radius 1 and `rings - 1` rings
  one unit deep; `cols` = `rows` = the number of rings. Ring 1 has 6 cells; a ring doubles when
  the doubled cells would still be a unit of arc wide, so every passage is at least one unit.
  Sides IN, CW, CCW, OUT… (`CIRCLE_BITS`; the centre has six ways out), links carry `back`.
  Openings are `rim: true` on the outer circle: Start first cell clockwise of the top; Finish
  opposite ('corners') or the farthest outer cell of the lower half. `toCircleWalls` gives arcs
  and radial lines (angles from the top, clockwise). Not with `shape`; no outputVersion change.
- `verifyMaze(maze)` → `{ ok, problems }`: walls agree between neighbours; outer boundary
  closed except at the two openings; spanning tree (all cells reachable from cell 0,
  passages = cells − 1); start/end/openings follow the endpoints rule; solution starts
  and ends right, moves only between adjacent cells through open walls, never revisits;
  stored metrics equal a fresh measurement.
- `toWallSegments(maze)` → `WallSegment[]` (`{ x1, y1, x2, y2 }` in cell units, x right
  0…cols, y down 0…rows). Runs of collinear wall edges merge into one segment; openings
  are gaps. Horizontal segments first (by y, then x), then vertical (by x, then y). An
  edge is drawn if either cell has the wall. 30×40: ~600 segments from ~1270 edges.
- Also: `mazePresets`, `MAZE_MIN_CELL_IN` (kids 0.4 in, adults 0.15 in: the maker's audience
  setting), `mazeGrid(cols, rows)`, `MAZE_WALL`, `MAZE_OPPOSITE`, `MAZE_ALGORITHMS`,
  `MAZE_ENDPOINTS`, `MIN_MAZE_SIZE`, `MAX_MAZE_SIZE`. The limits live in the leaf
  `maze/limits.ts` (re-exported by `generate.ts`), so page code reads them without the engine.

| Preset | cols | rows | algorithm | endpoints | minCellSizeIn |
|---|---|---|---|---|---|
| easy | 8–15 | 10–20 | backtracker | corners | 0.4 (kids) |
| medium | 16–28 | 21–36 | wilson | corners | 0.15 |
| hard | 19–45 | 29–56 | wilson | farthest | 0.15 |

The book builder picks the largest cols/rows within the range that `fitMaze` allows for
the trim at the preset's `minCellSizeIn` (rows ≥ cols for portrait pages). Difficulty
comes mostly from grid density. Each range's smallest maze fits all four common trims
(standard and large print) and its largest fits 8.5 × 11 in (tested in
`src/lib/pdf/maze.test.ts`). Largest maze per trim (standard print, with a heading;
large print in brackets, its 16 pt labels take more room):

| Trim | 0.4 in, corners | 0.4 in, farthest | 0.15 in, corners | 0.15 in, farthest |
|---|---|---|---|---|
| 8.5 × 11 | 18 × 20 (18 × 19) | 16 × 20 (16 × 19) | 49 × 56 (49 × 53) | 45 × 56 (42 × 53) |
| 8 × 10 | 17 × 17 (17 × 17) | 14 × 17 (14 × 17) | 46 × 50 (46 × 46) | 41 × 50 (39 × 46) |
| 6 × 9 | 12 × 15 (12 × 14) | 9 × 15 (9 × 14) | 32 × 43 (32 × 39) | 28 × 43 (26 × 39) |
| 5 × 8 | 9 × 12 (9 × 12) | 7 × 12 (7 × 12) | 26 × 36 (26 × 33) | 21 × 36 (19 × 33) |

A 'farthest' exit can be on any side, so its marker band is reserved beside the maze as
well: hard mazes are narrower than medium ones on the same trim. On 5 × 8 and 6 × 9 the
hard range therefore overlaps medium's; there hard differs by its farthest exit.

Metrics: `solutionLength` = cells on the path (ends included); `deadEnds` = cells with
one open passage, start and end excluded; `turns` = direction changes on the path;
`junctions` = path cells with 3+ open passages (places to go wrong); `score` =
solutionLength + turns + 3 × junctions, for ordering mazes of one size/preset.

Measured at 30×40, 100 seeds (dead ends as % of cells, mean solution cells, turns,
junctions, score) and time per maze:

| Algorithm | Dead ends | Solution | Turns | Junctions | Score | 30×40 | 100×100 |
|---|---|---|---|---|---|---|---|
| backtracker | 10.1% | 313 (133–577) | 196 | 28 | 594 | ~0.8 ms | ~8 ms |
| wilson | 29.0% | 125 (87–201) | 71 | 60 | 377 | ~1.3 ms | ~15 ms |
| prim | 35.2% | 78 (69–101) | 36 | 50 | 264 | ~0.9 ms | ~8 ms |

Decisions:

- One grid abstraction (`MazeGrid.neighbours(cell)`, N/E/S/W order) is the only way
  carving, BFS, metrics (turns use link sides, not index arithmetic) and verification
  find adjacent cells; outer walls are the sides with no neighbour. Masked shapes,
  circular and hex grids slot in as other `MazeGrid`s (Phase 2); `toWallSegments` is the
  one rectangular-only piece.
- Carving uses `fork('carve')` of the seed's RNG and starts every wall closed.
  Backtracker: explicit stack, random first cell. Wilson: cells in shuffled order, first
  one seeds the maze, random walks remember the last exit per cell (loop erasure).
  Prim: frontier-cell variant, random first cell, swap-remove picks.
- Openings are cleared in `cells` and also listed in `openings`. The endpoints rule
  never changes the carving: 'farthest' is the 'corners' maze with a different exit.
- 'farthest' exit: boundary cell other than the start with the largest BFS distance,
  ties to the highest index; its outer side by preference S, E, W, N.
- `solutionPath` comes from BFS parents; in a perfect maze it is the only path.
- Golden test: one fixed seed per algorithm at 8×6 → exact hex string of the cells.

## Word scramble (`scramble/`)

`generateScramble({ words, count?, deck?, blocklistVersion?, seed })` → `{ entries: [{ display,
word, scrambled }], seed, settings, outputVersion }`; `verifyScramble` never throws.
`SCRAMBLE_OUTPUT_VERSION` is its own constant (1).

- `word` is normalised as for word search (`normalizeWord`), 3 to `MAX_SCRAMBLE_LETTERS` (30).
- A scramble is never its own word, another listed word or a blocked word (both tiers);
  scrambles differ within a puzzle where the letters allow. 200 shuffles are sampled, then,
  for up to 40320 distinct orders, all are listed. A word with no usable order (one letter
  repeated, or every order spells a listed or blocked word) throws `ScrambleError` naming it:
  never dropped.
- `deck: { seed, index }` deals `count` words for puzzle `index` from one shuffle of the list:
  every word once before any repeats, none twice in a puzzle. The maker passes its own seed;
  a book section passes its own.
- Pages: `src/lib/pdf/scramble.ts` (`fitScramblePage` is the layout drawn; `drawScrambleSheet`
  is what a book would call; `scramblePool` holds the words and hints sizes are chosen from).
  The worker job kind is `scramble`, a book section type since R24 (`docs/book.md`).

## Crossword (`crossword/`)

`generateCrossword({ words, count?, deck?, seed })` → `rows` (cut to the letters), `entries`
(row, col, direction, number), `unplaced`. Clues never reach the engine: they belong to words by
grid form. 3 to 17 letters, at most 30 words a puzzle from a list of up to 500; grid side at most 21.

- Each of up to 60 attempts places words (loosely longest first; every third in any order) at the
  crossing with most crossings, then the squarest, smallest grid; waiting words are retried while
  any goes in. The best attempt has fewest left out, then smallest side and area. It stops after
  16 once every word is in. Bounded; 12 words take about a millisecond.
- `verifyCrossword`: every run of two or more squares is one listed word, numbering right, one
  piece, no word both placed and left out. `run-job` verifies every puzzle.
- Page (`pdf/crossword.ts`): one clue size for the whole set, clue columns under or beside the
  grid, answer pages mirror puzzle pages with grey letters. The layout needs the grids, so the fit
  check runs on finished puzzles; a smaller word count is named only after making it (second
  runner). Large print: squares of 30 pt or more, numbers and letters 16 pt.
- Maker: words left out are named and block Download until the visitor leaves them out.

## Workers (`src/lib/workers`)

All generation in the app goes through `createPuzzleClient()` (`@lib/workers`); pages
never call the engines directly.

```ts
const client = createPuzzleClient();          // worker started lazily on the first run
const results = await client.run(
  { jobId, bookSeed, items: [{ kind: 'sudoku', label: 'sudoku-1', options: { difficulty: 'hard' } }, …],
    onItemError?: 'abort' | 'continue' },     // default 'abort'
  { onProgress({ done, total }), onItem(item), onItemError(error), signal },
);                                            // → (PuzzleItem | PuzzleItemError)[] in item order
client.dispose();
```

- Files: `protocol.ts` (message types, `PROTOCOL_VERSION`), `run-job.ts` (`runJob`, the
  only code that calls engines; no Worker/DOM APIs), `host.ts` (worker side: checks
  messages, one job at a time), `puzzle.worker.ts` (connects host to `self`),
  `client.ts`, `yield.ts`.
- Seeds: item seed = `deriveSeed(bookSeed, label)`; labels must be unique in a job.
  Every item and item-error event carries its `seed`, so one puzzle can be regenerated
  alone with `generateX({ ...result.settings, seed })`. Results equal direct engine
  calls (tested in Node and checked in Chrome).
- Messages: page → worker `run { job }` and `cancel { jobId }`; worker → page job
  events with `jobId`. Every message carries `protocolVersion`; a mismatch is rejected
  on either side (`code: 'protocol'`).
- Job events: `progress { done, total }` (failed items count as done; sent at the start,
  at most every 50 ms, and at the end), `item { index, label, kind, seed, result }`,
  `item-error { index, label, kind, seed, code, message }`, then exactly one of
  `complete { total, failed }`, `cancelled { done, total }`, `fatal { code, message,
  index?, label? }`. Engine throws become `{ code: 'engine', message }`; a
  `WordSearchFillError` left after every reseed becomes `{ code: 'filler', message }`, and
  `filler` is then also the fatal code (instead of `item-failed`) when it stops the job.
- Error codes: `engine`, `filler`, `bad-job` (checked before any item: unknown kind, duplicate or
  empty label, bad seed, bad `onItemError`), `protocol`, `busy`, `item-failed` (with
  'abort'), `internal`. Messages count items from 1 ("Item 2 (\"maze-2\")"), `index`
  from 0. The client rejects `fatal` with `PuzzleJobError { code, index?, label? }`.
- Cancel: `runJob` checks `isCancelled` before each item; the worker yields between items
  so a cancel message is read. The client also terminates the worker on abort and
  rejects at once with the signal's reason (AbortError); the next run starts a fresh
  worker. A worker `error`/`messageerror` rejects the run and discards the worker.
- One job at a time per client; a second `run()` rejects. A pool would replace the
  `Runner` inside `client.ts` without changing callers.
- Fallback: without `Worker` (or if creating it throws) jobs run on the main thread,
  yielding between items; `run-job` is then loaded with a dynamic import, so pages with
  a worker don't download the engines twice.
- Bundling: Vite's `new Worker(new URL('./puzzle.worker.ts', import.meta.url),
  { type: 'module' })`, written inline (Vite only detects it there). Output:
  `dist/_astro/puzzle.worker-*.js` (~28 KB, Vite's default `iife` worker format).
- Build time: `runJobNow(job)` (`@lib/workers/run-now`, not in the index so islands never
  bundle the engines) runs a job in the current thread through the same `runJob`, for
  pages that render a sample puzzle as static HTML.

### PDF worker (`pdf.worker.ts`)

A second worker, apart from the puzzle worker (cancelling a puzzle run terminates that
one, and the PDF code is over 500 KB gzipped). `createPdfClient()` (`@lib/workers`):

```ts
const pdf = createPdfClient();          // nothing loads yet
pdf.prefetch();                         // starts the worker: downloads pdf-lib, fontkit, renderers
pdf.status;                             // 'idle' | 'loading' | 'ready' (the worker posted `ready`)
pdf.subscribe((status) => …);
const bytes = await pdf.exportPrintable(printableRequest, { signal });   // exportPrintable's input without fonts
const { blob, fileName, report } = await pdf.exportBook(spec, { onProgress, signal });   // docs/book.md, "Export"
```

- Files: `pdf-protocol.ts` (`PDF_PROTOCOL_VERSION` 3; `export`, `export-book`,
  `export-cover-template` (T23) and `cancel` requests; `ready`, `done` with a transferred ArrayBuffer, `progress`,
  `book-done` with the file name and preflight report, `error` with `issues` or `puzzle`),
  `pdf-host.ts` (checks the request, fetches the fonts it needs, calls `exportPrintable`,
  `exportBookBytes` or `coverTemplatePdf`), `book-export.ts` (the book pipeline), `pdf-fonts.ts`
  (`?url` imports of the TTFs; fetched once per worker, never on page load),
  `pdf.worker.ts`, `pdf-client.ts`.
- Errors reject with `PdfExportError { code }`: `doesnt-fit` (PdfFitError, the
  renderer's message), `guard` (PdfGuardError: a bug), `fonts` (fetch failed), `blocked`
  `engine` and `filler` (books), `protocol`, `internal`, `crashed` (worker error event; the next
  export starts a fresh worker). Aborting a book export terminates the worker too.
- `pdf-chunk.test.ts` walks every island's static imports: none reaches pdf-lib, the
  host, the book export, `run-job` or an engine; the client loads them only with
  `new Worker(new URL(…))` or `import()`. Checked in Chrome too (T15b): no page requests
  the PDF chunk or a font until a PDF is asked for.
- Without Worker (or if creating it throws) the same host runs on the main thread,
  loaded with a dynamic import (`pdf-host-*.js`, never fetched when the worker works).
- Measured (T11, headless Chrome): the worker bundle is 1.18 MB, 525 KB gzipped; a Letter
  word search with its answer page downloads ~0.4 s after the click once prefetched.
  T15b added the engines and the book pipeline: 1,179,540 → 1,259,447 bytes (+80 KB),
  523 → 551 KB gzipped (+28 KB).

- Measured: 120-item mixed job (50 word searches 15×15/15 words, 50 sudoku across all
  difficulties, 20 mazes 25×32) in ~1.7 s in Node alone (~3.3 s while the full suite
  runs in parallel).

## PDF writer (`src/lib/pdf`)

Pure TypeScript over pdf-lib 1.17 and @pdf-lib/fontkit, no DOM, so it runs in the worker.
Font bytes are passed in; nothing here fetches. Everything is exported from `@lib/pdf`.

```ts
const doc = await createDocument({
  title, author, subject?, creationDate? = now,   // producer and creator: site.name
  fonts: { 'geist-regular': bytes, … },           // each one passed is embedded, subset
  record? = false,                                // record bounding boxes (tests)
});
const page = addPage(doc, { trim: getTrim('6x9'), bleed: false });   // or addPageOfSize(doc, { width, height })
const box = contentBox({ trim, pageCount, pageNumber, bleed });      // @lib/kdp, in points
drawWordSearch(page, box, result, { mode?, largePrint?, title?, puzzleNumber?, wordBank? = true, gridLines? });
drawSudoku(page, box, result, { mode, largePrint?, title?, puzzleNumber?, difficultyLabel? });
drawMaze(page, box, maze, { mode, minCellSizeIn, largePrint?, title?, puzzleNumber?, difficultyLabel?, compact? });
drawAnswerThumbnail(kind, page, box, result, { label, largePrint? });   // solutions pages
// each → { ok: true, layout } | { ok: false, code: 'doesnt-fit', error }; nothing drawn on error
renderWordSearch(page, layout, result, { mode, gridLines, answerStyle });   // a laid-out puzzle (fit check's layout);
renderSudoku(page, layout, result, mode); renderMaze(page, layout, maze, mode);   // the book renderer draws these
const bytes = await doc.save();
const printable = await exportPrintable({ kind, result, pageSize, includeAnswerPage, largePrint, title?, credit?, fonts, creationDate? });
```

- Files: `document.ts`, `fonts.ts` (PDF_FONTS, PDF_CHARSET, PDF_FONT_FEATURES,
  fontMetrics), `fontkit.ts` (fontkit, unwrapFontkit), `page-size.ts` (pageSizePt),
  `printable-layout.ts`, `fit.ts` (the UI entry), `font-metrics.ts` (generated), `page.ts` (PdfPage),
  `guards.ts` (SHADES, ANSWER_SHADE, LARGE_PRINT_MIN_FONT_PT, assert*), `text.ts`,
  `layout.ts` (puzzleHeading, layoutHeading, PdfFitError), `shapes.ts` (capsulePath),
  `wordsearch.ts`, `sudoku.ts`, `maze.ts`, `thumbnail.ts`, `sheet.ts`, `sudoku-sheet.ts`,
  `maze-sheet.ts`, `printable.ts`.
- Fonts (`PDF_FONTS`): `geist-regular`, `geist-medium`, `geist-semibold`,
  `atkinson-regular`, `atkinson-bold`; static TTFs in `src/assets/fonts-pdf/`. Each embeds
  as a Type0/Identity-H subset named `<TAG>+<PostScript name>` with a fixed six-letter
  tag (pdf-lib would add a random suffix), laid out with `PDF_FONT_FEATURES` (`tnum` on:
  one width per digit; `liga` off: Geist would turn "ffl" into one glyph). `PDF_CHARSET`
  (with © since T15, for the copyright page) is tested to survive subsetting glyph for
  glyph; the book layout refuses seller text outside it. Import fontkit through `fonts.ts`:
  its ESM build (browsers, workers) exports it only as `default`, which a namespace
  import misses (Node's CJS interop hides that; only the browser check caught it).
- Font metrics without fonts: `scripts/gen-font-metrics.mjs` writes `font-metrics.ts`
  (ascent, descent, cap height, advance width of every Basic Latin, Latin-1 and Latin
  Extended-A character, per font, with the features applied). All layout measures with
  `fontMetrics(id)`, so fit checks run before any font is fetched. pdf-lib draws glyph
  advances only (no kerning), so `measureText` equals pdf-lib's width exactly (tested);
  fonts.test.ts fails while the table and the TTFs disagree: rerun the script.
- `PdfPage` draws only through `path(commands, style, { role?, cap?, join? })`, `line`,
  `polyline`, `rect`, `fill` and `text(text, { x, y, font, size, shade?, role? })`. Guards
  (always on, they throw `PdfGuardError`): stroke ≥ 0.75 pt, every shade from `SHADES`
  (black 1, dark 0.6, mid 0.3, light 0.15), text ≥ 7 pt, glyph present, finite
  coordinates. DeviceGray only. Caps: butt (default), square (maze walls, so corners and
  T-junctions close), round (maze path). The recorded box is the points ± half the
  stroke (square caps: each segment's extended corners). One font resource per page.
- Roles: `answer` marks the answer layer, `credit` the printable's footer line.
- Text: `measureText(font, text, size)`, `fitTextInBox`, `wrapText`.

### Shared rules

- Heading on top (`puzzleHeading`: "Puzzle 12: Animals", "Solution 12: Animals",
  "Animals: solution", optional " · Hard"), content centred below; thumbnails sit right
  under their label instead.
- Grey marks: every answer mark is drawn in `ANSWER_SHADE` (60%) with role `answer`;
  puzzle content (letters, digits, walls, lines) is black. The harness enforces both.
- Large print: Atkinson Hyperlegible only (bold headings and labels), every text item
  ≥ `LARGE_PRINT_MIN_FONT_PT` (16) except the credit line. 16 pt is our rule, not KDP's
  (KDP only sets 7 pt). One exception: answer thumbnails with `largePrintAnswers:
  'compact'` may set grid letters and digits down to `LARGE_PRINT_COMPACT_ANSWER_MIN_FONT_PT`
  (12); their labels stay at 16.
- Compact (`compact: true` on `fitSudoku`, `fitMaze`, `fitWordSearch`): one of several
  puzzles on a page. Sudoku and maze take a small "Puzzle N" label; word search keeps its
  heading size. Label and puzzle are centred together in the box (mazes centre the room
  both marker bands reserve, so the exit side never moves a maze and a row lines up).
- Fit checks: `fitWordSearch(box, spec, options)`, `fitSudoku(box, options)`,
  `fitMaze(box, spec & options)`, `fitAnswerThumbnail(kind, box, spec, options)`. Each
  needs no fonts and no puzzle (`wordSearchSpec(result)` / `mazeSpec(result)` build the
  spec from a result; before generating, pass rows, cols and the word list, or cols, rows
  and endpoints). The renderers call the same function and draw its layout, so they can't
  disagree (tested over the matrix). Word search and maze answers also carry `largest`:
  the biggest grid that fits at the minimum size.
- Refusals name the size it would get and what to change ("Use a grid of 13 × 13 or
  smaller", "Use at most 24 columns and 33 rows", "Choose a larger trim size or fewer
  puzzles per page", thumbnails: "Put fewer solutions on each page").

### Word search

- Cells are square and fill the width or the height left (max 40 pt); letters 0.58 ×
  cell (Geist Medium, ≥ 8 pt), centred on the cap height. Word bank: display forms sorted
  with `localeCompare(…, 'en')`, balanced columns of equal width, as many as fit; 11 pt,
  shrinking by 0.5 pt to 9 pt before the grid gives up. Large print: letters 0.6 × cell,
  ≥ 16 pt, cell ≤ 54 pt, bank 18 → 16 pt (never smaller: else "doesn't fit"), bold 24 pt
  heading. Frame 1 pt (1.25 large print); optional grid lines 0.75 pt. Jumbo print (T21):
  `minLetterPt` and `minBankPt` raise the style's floors (never lower them; the bank starts at
  its floor if that is higher); `JUMBO_PRINT` is 24 pt letters and an 18 pt bank, used with
  large print by printable sets marked `jumbo`. A grid that can't reach the floor doesn't fit,
  with the usual "Use a grid of N × N or smaller". The harness checks it with `minText`.
- Hidden message (R16, `message-block.ts`): under the word bank, a line saying how to read it
  and a blank per letter (answer page and thumbnails: the message). `WordSearchSpec.message`
  comes from the result's settings; puzzle and answer pages reserve the same height, so the
  grid doesn't move. Pages of several puzzles use a shorter line and smaller, tighter type
  (large print keeps 16 pt). Without a message the layout is exactly as before.
- Answer mode: `answerStyle` 'line' (default, `DEFAULT_ANSWER_STYLE`) or 'capsule', on
  pages, thumbnails (`answerStyle` in the word search thumbnail options) and printables. Capsule: an outline
  (1 pt, 1.5 large print, 60% grey) around each word from its first to its last cell
  centre; radius 0.36 × cell, 0.30 for diagonals (see decisions). Line: one round-capped
  60% grey line through the letter centres, 0.15 × cell wide (≥ 1 pt), running 0.2 cell
  past the first and last centres; crossing words form an X. Either way the marks are
  drawn first, then found letters in Geist SemiBold (Atkinson Bold) black on top.
  `answerMarks(layout, placements, answerStyle)` gives the shapes in page points; the
  renderer and the web preview both draw them.
- Thumbnails: label 9 pt, letters 0.62 × cell ≥ 7 pt (16 large print), frame 0.75 pt, no
  bank. 15 × 15 fits 4 per 6 × 9 page (2 × 2, also at 151–300 pages: 7.04 pt) and 6 per
  8.5 × 11; 5 × 8 fits 12 × 12 four up, 15 × 15 two up; 9 per page never fits on 5 × 8.

### Sudoku

- 9 × 9 square grid, cell ≤ 48 pt (60 large print). Thin lines 0.75 pt (1 large print),
  box lines and frame 2 pt (2.5): thin lines, then box lines, run frame centre to frame
  centre with butt caps, and the frame (miter) is drawn last over their ends, so every
  joint closes with no gap or overhang.
- Digits 0.55 × cell (≥ 8 pt; large print 0.6, ≥ 16), tabular, centred on the cap
  height. Puzzle mode: givens in Geist Medium. Answer mode: givens Geist SemiBold black,
  filled-in digits Geist Regular in 60% grey (Atkinson Bold / Regular in large print).
- Thumbnails: digits 0.75 × cell ≥ 7 pt, box lines 1.25 pt. Nine fit a 5 × 8 page.
- 6 × 6 and 4 × 4 (T20b): `size` in `fitSudoku`, sheets and `fitAnswerThumbnail('sudoku',
  box, { size })`; drawing reads the size from the grid (`gridSizeOf`, 81, 36 or 16 cells)
  and refuses a layout for another size. Thick lines bound columns every `boxCols` and rows
  every `boxRows`; for 9 × 9 the drawing order is unchanged (byte-identical PDFs). Cells may
  grow past the style's `maxCell` by `SMALL_CELL_SCALE` (6 × 6 ×1.25, 4 × 4 ×1.5). A sheet
  holds one size. `blankSudoku(size)`. Every guard as before; harness tests at 1, 2, 4 and 6
  a page on Letter, A4 and the four common trims (`small-sudoku.test.ts`).

### Maze

- Walls from `toWallSegments()`, black, square caps, width 0.075 × cell clamped to
  0.75–2.5 pt. Cells ≤ 72 pt; a cell under `minCellSizeIn` doesn't fit.
- Start and Finish: an arrow (shaft plus filled head) outside each opening, pointing in at
  the entrance and out at the exit, with a label beyond it; never over a wall (tested).
  Labels 10 pt Geist Medium (16 pt Atkinson Bold in large print); markers grow with the
  minimum cell up to 1.5× (0.4 in kids' cells: 14.4 pt labels). Bands for them are
  reserved before the maze exists (above; below; beside for 'farthest'), so the cell
  size never depends on where the exit turns out to be.
- Answer mode: the solution as one solid polyline through the cell centres, from opening
  to opening, 60% grey, round caps and joins, width 0.25 × cell clamped to 0.75–6 pt
  (always under half the corridor). Collinear points are dropped.
- Drawing: `mazeDrawing(layout, maze, mode)` returns everything a laid-out maze draws
  (heading, solution polyline, wall segments, each marker's shaft, head and label) as plain
  points; `renderMaze` draws it through `PdfPage` and the web preview (`maze-page.ts`) flips
  it into SVG, so the two can't disagree. Layouts carry `bounds` (the box they were fitted
  in; labels stay inside it) and `block` (the maze with its edge and marker bands).
- Options: `difficultyLabel` ("Maze · Easy") and `compact` (a sheet's "Puzzle N" label at
  the style's `label` size, 12 pt or 18 pt large print, with the maze right under it, the
  two centred in the box).
- Thumbnails: no markers, cells ≥ 0.05 in, walls ≤ 1.5 pt, path ≤ 3 pt. Nine 20 × 26
  mazes fit a 5 × 8 page; 40 × 52 doesn't.

### Answer thumbnails (`thumbnail.ts`)

`drawAnswerThumbnail(kind, page, box, result, { label, largePrint?, largePrintAnswers? })`
for T15's solutions pages (`largePrintAnswers`: 'full' by default, 16 pt letters and
digits; 'compact' allows 12 pt, the book's default); `thumbnailBoxes(box, count, { largePrint? })` splits a content box into equal cells
in reading order (9 pt gaps, 18 large print), choosing up to 3 columns for the largest
square below each label (on a portrait page 4 → 2 × 2, 6 → 2 × 3, 9 → 3 × 3).

### Book pages (`page-number.ts`, `sheet.ts`)

`layoutPageNumber(box, n, { side, position, largePrint })` places a book page's number in
a footer band inside the content box (`pageNumberBand`: 9 pt Geist plus a 9 pt gap; large
print 16 pt Atkinson plus 12); `pageBody(box)` is the box above the band, which the
puzzles and their fit checks get. `sheetGrid(area, { count, largePrint, labelRoom,
columns? })` is the multi-up cell split (sheet gap) that sheets use below their heading
and the book builder's 2- and 4-up puzzle pages use for the whole body (docs/book.md).

### Printables (`printable.ts`)

- `exportPrintable({ kind, result, pageSize, includeAnswerPage, largePrint, title?, credit?,
  fonts, creationDate? })` → PDF bytes: the puzzle on page 1, its answer on page 2.
  Maze and sudoku take `results` (1, 2, 4 or 6) in place of `result`, and
  `difficultyLabel?`; maze input adds `minCellSizeIn`. Throws `PdfFitError` (code 'doesnt-fit') with the
  renderer's message.
- Sheets (`sheet.ts`, shared by sudoku and maze printables): 1, 2, 4 or 6 puzzles per page
  (`SHEET_COUNTS`). One puzzle is the kind's ordinary page with its full-size answer page.
  Several: `sheetCells` lays out the page heading (title · difficulty) of both pages and
  splits the room below the lower one into `thumbnailBoxes` cells (gap 18 pt, 24 large
  print); each kind lays a puzzle out per cell (compact: centred in its cell with its
  "Puzzle N" label), so the block is centred below the heading. The answer page mirrors the puzzle
  page: the same cells and layouts (labels included), drawn in answer mode. Answer
  thumbnails stay for the book's solutions section.
- Maze sheets (`maze-sheet.ts`, `fitMazeSheet` / `drawMazeSheet`): mazes of one size and
  endpoints, always in two columns (tall cells suit portrait mazes; the square-cell choice
  would stack two wide cells for 2 per page), each by `fitMaze({ compact: true })` with its
  Start and Finish inside its cell. `fitMazeSheet(box, { count, mode, spec, exitSides?,
  minCellSizeIn, … })` also returns `largest` per cell; pass `exitSides` to place real
  mazes. Largest maze per count on Letter (both pages, default credit; 1 / 2 / 4 / 6 per
  page): kids corners 18 × 19, 8 × 18, 8 × 6, 8 × 3; adults corners 49 × 55, 23 × 52,
  23 × 21, 23 × 10 (farthest is 2–4 columns narrower). Tested in `maze-sheet.test.ts`.
  Maze printable input: `results` (1, 2, 4 or 6), `minCellSizeIn`, `difficultyLabel?`.
- Sudoku sheets (`sudoku-sheet.ts`, `fitSudokuSheet` / `drawSudokuSheet`): one puzzle is
  the ordinary sudoku page (identical elements, tested). Several use `fitSudoku({ compact:
  true })` per cell: a "Puzzle N" label (12 pt, shrinking to 10; 18/16 large print) with
  the grid right under it. Counts that fit both pages (title, difficulty, default credit):
  Letter, A4 and 8.5 × 11 all four (large print 1, 2, 4); 8 × 10 all four (large print 1,
  2); 6 × 9 all four (large print 1); 5 × 8 1, 2, 4 (large print 1). Tested on all six sizes.
  Sheet labels (`SudokuSheetLabels`, T20): `firstNumber` (a pack's second 4-up sheet starts
  at "Puzzle 5"), `numbered` (one per page: "Puzzle 3: Sudoku · Easy"), `puzzleLabels` (a
  level on each label, "Puzzle 2 · Medium", for a sheet that mixes levels) and
  `unlabelled` (no labels, no room kept for them). `sudokuPackSheets(levels, perPage, {
  numbered })` splits a pack into sheets with those labels: a sheet of one level names it in
  the heading, a mixed one on each label. Printables may also put 3 on a sheet
  (`PRINTABLE_SHEET_COUNTS`): `sheetGrid` lays it two over one, the 2 × 2 cells with the
  third centred. The makers still offer `SHEET_COUNTS` (1, 2, 4, 6).
- Blank sudoku sheets (`fitBlankSudokuSheet` / `drawBlankSudokuSheet`, T20): 1, 2, 4 or 6
  empty grids (`BLANK_SUDOKU`: all zeros) under a title line, unlabelled, drawn by
  `renderSudoku` in puzzle mode, so lines and guards are the sudoku page's (thin 0.75 pt,
  box lines and frame 2 pt). No answer page. Tested at every count on Letter and A4.
- Printable packs (`printable-pack.ts`, `exportPrintablePack`; the site's printable sets,
  T19–T20): `kind: 'wordsearch'` (each puzzle a page; answers as full pages or a
  thumbnail key), `'sudoku'` (sheets of `perPage`, a whole number of them; every puzzle
  sheet, then a mirrored answer sheet for each, in order; `heading` is the page title) and
  `'sudoku-blank'` (`pages` of `perPage` grids, no answers). `printablePackFonts` lists only
  the fonts a kind draws (blank grids: the heading and credit fonts).
- `pageSize`: 'letter' (8.5 × 11 in) or 'a4' (210 × 297 mm), home printing with 0.5 in
  margins all round (`HOME_PAGE_SIZES`, `HOME_MARGIN_IN`; not KDP rules), or a KDP trim id
  (its `contentBox` at the trim's minimum page count, page 1 right-hand, page 2 left).
- Credit: "Made with <site.name> · <site host>", 8 pt Geist Regular (Atkinson Regular in
  large print), centred at the foot; default on for Letter and A4, off for trims. Never
  required: generated puzzles are free for any use.
- `printableLayout(pageSize, { page, credit, largePrint })` gives the page size, content
  box, puzzle box and credit line (the UI fit-checks with `box`); `printableFonts(kind,
  options)` lists the fonts to fetch; only those are embedded. Same input and
  `creationDate`, same bytes (tested per kind).

### Two entries: `@lib/pdf` and `@lib/pdf/fit`

`@lib/pdf/fit` is the layout half for islands: fit checks, `printableLayout`,
`printableFonts`, `answerMarks`, `cellCentre`, styles and font metrics, with no pdf-lib or
fontkit (`fit.test.ts` walks its imports and fails if it reaches either). Only the PDF
worker imports `@lib/pdf`. fontkit lives in `fontkit.ts` (only `document.ts` imports it),
`pageSizePt` in `page-size.ts`, and the printable geometry in `printable-layout.ts`
(`printable.ts` re-exports all three groups, so `@lib/pdf` keeps its API).

### Verification harness (`src/lib/pdf/__tests__/harness.ts`)

`loadFontBytes(ids?)`; `inspectPdf(bytes)` (pages and MediaBox, metadata, fonts with
FontFile2, subset tag, ToUnicode); `pdfProblems(pdf, pageSizes)`; `elementProblems(elements,
box, { largePrint?, compactAnswers? })`: outside the box, line < 0.75 pt, text < 7 pt (16 pt
in large print, credit excepted; 12 pt inside the `compactAnswers` boxes, the thumbnails'
grids with compact large-print answers), shade not allowed, an answer mark not in ANSWER_SHADE, non-answer text
not black. Matrices: `wordsearch.matrix.test.ts` (48 pages) and `puzzles.matrix.test.ts`
(54 seeds per type on 8.5 × 11, 8 × 10, 6 × 9, 5 × 8, Letter, A4: all difficulties and
maze algorithms, both modes, large print on and off, a thumbnail each, fit = draw).

### Measured

- Node: 50 pages of 15 × 15 word search (25 puzzles, 25 solutions) at 6 × 9: ~210 KB,
  ~0.9 s with font embedding.
- T10's hand-assembled 200-page book (6 × 9): 995 KB, PDF in ~3.1–3.7 s. Replaced in T15 by
  `src/lib/book/render.benchmark.test.ts`, the real 228-page, 300-puzzle book from
  `renderBook` (figures in docs/book.md, "Rendering").
- Headless Chrome, Web Worker (T10b check): the same 50-page export in ~0.65–0.73 s (fonts
  fetched in ~10 ms from cache), returned as a transferred ArrayBuffer and turned into a
  blob download. The worker bundle with pdf-lib and fontkit is 1.18 MB, 523 KB gzipped
  (pdf-lib ~207 KB and fontkit ~341 KB gzipped on their own); the TTFs add ~59–61 KB
  gzipped each (Geist), ~30 KB (Atkinson). No other page loads any of it.

## Number fill-in (`fillin/`)

`generateFillin({ size? = 13, seed })` → `{ rows, entries: [{ row, col, direction, length,
number }], seed, settings: { size }, outputVersion }`; `verifyFillin` never throws.

- Sizes 9, 11, 13, 15, 17 (`limits.ts`: each with its longest number and fewest and most
  numbers; the fit check plans for the most, so changing them changes output).
- Layout: criss-cross spaces, each crossing an earlier one, none alongside or end to end, so
  every run of two or more cells is a space. The first is the only one of the longest length
  (the solver’s starting place). Digits are random, none starting a number with 0.
- One solution: `countFillins` (backtracking, fewest candidates first, `FILLIN_NODE_LIMIT`)
  must find exactly one, or other digits are drawn (10 a layout, 40 layouts), else
  `FillinError`. Over 5000 seeds no run failed; the slowest took about 60 ms.
- Pages: `src/lib/pdf/fillin.ts` (`fitFillinPage` is the layout drawn, from the grid size
  alone; `drawFillinSheet`; `renderFillinGrid` is the grid alone, for book solutions). The
  worker job kind is `fillin`, a book section type since R26 (`docs/book.md`).

## Nonogram (`nonogram/`)

- `generateNonogram({ size, source, picture?, seed })` (10, 15, 20; 'pictures' or 'random'),
  `verifyNonogram`, `pickPictures`. `NONOGRAM_OUTPUT_VERSION` 1.
- Proof: `solve.ts` settles only forced cells, line by line. A puzzle it finishes has one
  solution and needs no guessing; anything else is refused (some unique puzzles included).
- Pictures (`pictures.ts`, original): add rather than change; a set uses them in a seeded order,
  none twice. Random: mirrored, repaired square by square until solvable, at most 60 × 60 tries.
- Lines hold at most `NONOGRAM_MAX_RUNS` numbers, so a page's sizes follow from the grid size
  alone. Pages: `src/lib/pdf/nonogram.ts`; worker job kind `nonogram` (not a book section).
