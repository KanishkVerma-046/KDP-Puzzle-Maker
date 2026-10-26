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

## Sudoku (`sudoku/`)

```ts
generateSudoku({
  difficulty: 'easy' | 'medium' | 'hard' | 'expert', seed,
  symmetry? = 'rotational' | 'none', maxAttempts? = 5000,
}) → {
  puzzle: number[81], solution: number[81],   // row-major, 0 = empty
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
  reading) for empty, whitespace ignored. Also `SUDOKU_TECHNIQUES` (name, band, weight),
  `SUDOKU_DIFFICULTIES`, `MIN_CLUES`, `geometry(size)`, `SUDOKU_9X9`.
- Size: every function takes the layout from one `SudokuSize { boxRows, boxCols }`
  (`geometry.ts`, digits = boxRows × boxCols, ≤ 16, bitmask candidates). Only 9×9 is
  generated and tested; 4×4, 6×6, 16×16 are Phase 2 (`generateSudoku` has no size
  option yet).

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

- `verifyMaze(maze)` → `{ ok, problems }`: walls agree between neighbours; outer boundary
  closed except at the two openings; spanning tree (all cells reachable from cell 0,
  passages = cells − 1); start/end/openings follow the endpoints rule; solution starts
  and ends right, moves only between adjacent cells through open walls, never revisits;
  stored metrics equal a fresh measurement.
- `toWallSegments(maze)` → `WallSegment[]` (`{ x1, y1, x2, y2 }` in cell units, x right
  0…cols, y down 0…rows). Runs of collinear wall edges merge into one segment; openings
  are gaps. Horizontal segments first (by y, then x), then vertical (by x, then y). An
  edge is drawn if either cell has the wall. 30×40: ~600 segments from ~1270 edges.
- Also: `mazePresets`, `mazeGrid(cols, rows)`, `MAZE_WALL`, `MAZE_OPPOSITE`,
  `MAZE_ALGORITHMS`, `MAZE_ENDPOINTS`, `MIN_MAZE_SIZE`, `MAX_MAZE_SIZE`.

| Preset | cols | rows | algorithm | endpoints |
|---|---|---|---|---|
| easy | 8–15 | 10–20 | backtracker | corners |
| medium | 16–28 | 21–36 | wilson | corners |
| hard | 29–50 | 37–65 | wilson | farthest |

The book builder picks cols/rows within the range to suit the trim size (rows ≥ cols for
portrait pages). Difficulty comes mostly from grid density.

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
  index?, label? }`. Engine throws become `{ code: 'engine', message }`.
- Error codes: `engine`, `bad-job` (checked before any item: unknown kind, duplicate or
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
const page = addPage(doc, { trim: getTrim('6x9'), bleed: false });   // one page, never spreads
const box = contentBox({ trim, pageCount, pageNumber, bleed });      // @lib/kdp, in points
const fit = drawWordSearch(page, box, result, {
  showAnswers?, largePrint?, title?, puzzleNumber?, wordBank? = true, gridLines? = false,
});  // → { ok: true, layout } | { ok: false, code: 'doesnt-fit', error }; nothing drawn on error
const bytes = await doc.save();
```

- Files: `document.ts` (createDocument, addPage, pageSizePt), `fonts.ts` (PDF_FONTS,
  PDF_CHARSET), `page.ts` (PdfPage), `guards.ts` (SHADES, assert*), `text.ts`,
  `shapes.ts` (capsulePath), `wordsearch.ts` (layoutWordSearch, drawWordSearch,
  WORD_SEARCH_STYLES, wordSearchHeading).
- Fonts (`PDF_FONTS`): `geist-regular`, `geist-medium`, `geist-semibold`,
  `atkinson-regular`, `atkinson-bold`; static TTFs in `src/assets/fonts-pdf/`. Each embeds
  as a Type0/Identity-H subset named `<TAG>+<PostScript name>` with a fixed six-letter
  tag (pdf-lib would add a random suffix). `PDF_CHARSET` (A–Z, a–z, 0–9, Latin-1 letters,
  punctuation, curly quotes, dashes, ×) is tested to survive subsetting glyph for glyph.
- `PdfPage` draws only through `path(commands, { stroke?, fill? })`, `line`, `polyline`,
  `rect`, `fill` and `text` (one black line of text, left end of the baseline at x, y).
  Guards (always on, they throw `PdfGuardError`): stroke ≥ 0.75 pt, fills and stroke
  shades from `SHADES` (ink coverage: black 1, dark 0.6, mid 0.3, light 0.15; under 10%
  names KDP's minimum), text ≥ 7 pt, glyph present in the font, finite coordinates.
  Colour is DeviceGray only. Strokes use round joins and butt caps (rect: miter at right
  angles), so the recorded box is the path's points (Bézier control points included)
  plus half the stroke width. Each font gets one resource name per page (pdf-lib's own
  `drawText({ font })` adds one per call: 60 entries for 60 letters, 75% larger files).
- Text: `measureText(font, text, size)`, `fitTextInBox(font, text, { width, height?, size,
  minSize? })` (largest size ≤ size that fits, in 0.01 pt steps; error under minSize or
  7 pt), `wrapText(font, text, { size, width })` (greedy at spaces; a word wider than the
  line is an error). Results are `{ ok: true, … } | { ok: false, error }`.
- Word search layout: heading at the top of the box (semibold 18 pt, may shrink to 12),
  then the grid and word bank centred in the rest. Cells are square and fill the width or
  the height left over (max 40 pt); letters are 0.58 × the cell (Geist Medium, ≥ 8 pt),
  centred on the cap height. Word bank: display forms sorted with `localeCompare(…, 'en')`,
  balanced columns (lengths differ by ≤ 1, longer first) of equal width, as many as fit;
  11 pt, shrinking by 0.5 pt to 9 pt before the grid gives up. Large print: Atkinson
  Hyperlegible (bold heading 24 pt, letters 0.6 × cell, ≥ 16 pt, cell ≤ 54 pt, bank 16 →
  14 pt). Frame 1 pt (1.25 large print); optional grid lines 0.75 pt. Headings: "Puzzle 12:
  Animals", "Solution 12: Animals", "Animals: solution".
- "Doesn't fit" names the letter size it would need and the largest grid that fits
  ("Use a grid of 13 × 13 or smaller", or rows and columns for a non-square grid, or "choose
  a larger trim size" below 10). 8.5 × 11 in fits every standard grid up to 25 × 25; 5 × 8
  in refuses the largest.
- Answer key: a capsule outline (1 pt, 1.5 large print, black) around each placed word,
  from its first to its last cell centre, radius 0.36 × cell, drawn under the letters.
  Chosen over a grey fill: overlapping fills merge into one blob where words cross, while
  outlines stay separate, and a 15% tint depends on press variation (outlines don't). At
  0.36 the outline clears the letter and parallel diagonal neighbours (0.354 × cell apart
  from the centre line) barely touch; 0.4 overlapped them.
- Determinism: same input and `creationDate` → byte-identical PDF (tested).
- Verification harness (`src/lib/pdf/__tests__/harness.ts`, for T10b and T15):
  `loadFontBytes(ids?)` reads the TTFs; `inspectPdf(bytes)` parses a PDF back (pages and
  MediaBox, metadata, every font's FontFile2, subset tag and ToUnicode map);
  `pdfProblems(pdf, pageSizes)` (page count, exact MediaBox, embedded and subset fonts);
  `elementProblems(page.elements, box)` (outside the box, line < 0.75 pt, text < 7 pt,
  shade not allowed); `glyphShape(font, glyphId)`. `wordsearch.matrix.test.ts` runs 48
  pages (four trims × large print × answers × 3, sizes 10–25, all presets).
- Measured (Node): 50 pages of 15 × 15 (25 puzzles, 25 solutions) at 6 × 9 in: ~210 KB,
  ~0.9 s including font embedding.
