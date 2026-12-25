# Changelog

Changes that affect generated output. Sellers regenerate books from seeds, so every
change that makes an existing seed and settings produce a different puzzle is listed
here, per engine, with the engine's `outputVersion`.

Policy (see `docs/engines.md`):

- Data that affects output (blocklists, letter weights) is versioned (`_V1`, `_V2`, …).
  New data adds a version; old versions are kept, and settings record the version used.
- An algorithm change that alters output bumps the engine's `outputVersion` and gets an
  entry here. Old algorithms are not kept.
- outputVersion values freeze at the first public launch; before that, golden tests may
  be updated.

Printable sets (T19): the site's ready-made PDFs (`src/content/printables`) freeze with
these versions at launch; see `docs/engines.md`.

## Book and cover files

- 2026-12-25: a book with solutions turned off no longer says “The solutions at the back …” on
  its word search and maze how-to-play pages. Puzzles, seeds and `outputVersion` are unchanged,
  and books with solutions are the same byte for byte.
- 2026-12-25: the cover template’s barcode box moved 0.125 in up and left, to 0.25 in from the
  spine and trim.

## Word search

### outputVersion 1 (2026-10-25)

- First versioned release. Results carry `outputVersion: 1`; settings record
  `blocklistVersion: 1` and `letterFrequencyVersion: 1`.
- Blocklist split into two tiers (`BLOCKLIST_STRICT_V1`, `BLOCKLIST_GRID_ONLY_V1`).
  Grid-only words (ASS, RAPE, …) are now refilled when filler spells them, which
  changes some grids made before this release with the default blocklist.
- Accented letters are folded to A–Z (Café → CAFE) instead of rejected.
- 2026-11-09: grids of 8 and 9 per side are accepted (jumbo printables); the makers and
  the builder still offer 10–25. No existing seed and settings change.

## Maze

### outputVersion 1 (2026-10-25)

- First release: rectangular perfect mazes (2–100 per side), backtracker, Wilson and
  Prim algorithms, 'corners' and 'farthest' endpoints.

## Sudoku

### outputVersion 1 (2026-10-25)

- First release: 9×9, rotational or no symmetry, four technique bands.
- Pre-launch rebalance (still outputVersion 1, nothing published yet): skyscraper and
  2-string kite join the Hard band; easy puzzles stop at a clue target drawn from 34–40
  (was: as few as 36 allowed). Easy and hard golden puzzles changed.
- 2026-11-09 (T20b, still outputVersion 1): `size` 6 and 4 (kids' grids, easy and medium,
  singles only) and the 4 × 4 `deck`. 9 × 9 output is unchanged: the same puzzles and the
  same settings object (no `size` key), checked by the goldens and by every 9 × 9 printable
  file staying byte-identical. Job runs now remake a sudoku that repeats an earlier one in
  the job from `deriveSeed(seed, 'repeat-N')`; on 9 × 9 that never happens in practice.
