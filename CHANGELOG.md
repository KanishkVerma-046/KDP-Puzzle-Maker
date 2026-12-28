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

## Nonogram

- 2026-12-29: new engine (R27), `NONOGRAM_OUTPUT_VERSION` 1, with its picture set. No other engine’s output changed.

## Crossword

- 2026-12-28: new engine (R30), `CROSSWORD_OUTPUT_VERSION` 1. No other engine’s output changed.
- 2026-12-29: a book builder section type (R31); no output change.

## Number fill-in

- 2026-12-28: a book builder section type (R26); no output change.
- 2026-12-28: new engine (R25), `FILLIN_OUTPUT_VERSION` 1. No other engine’s output changed.

## Word scramble

- 2026-12-28: new engine (R23), `SCRAMBLE_OUTPUT_VERSION` 1. No other engine’s output changed.

## Book and cover files

- 2026-12-28: the book builder takes word scramble sections (R24). Books without one are the same
  byte for byte; no `outputVersion` changed.

- 2026-12-25: a book with solutions turned off no longer says “The solutions at the back …” on
  its word search and maze how-to-play pages. Puzzles, seeds and `outputVersion` are unchanged,
  and books with solutions are the same byte for byte.
- 2026-12-25: the cover template’s barcode box moved 0.125 in up and left, to 0.25 in from the
  spine and trim.

## Word search

- 2026-12-25 (still outputVersion 1): **blocklist version 2** (`BLOCKLIST_STRICT_V2`,
  `BLOCKLIST_GRID_ONLY_V2`), now the default: 33 more slurs, sexual words and disguised profanity
  that filler letters could spell. Mostly only grids that held one of them change (the filler is
  redrawn; where placed letters alone spelled it, the words are placed again); a few others differ
  by some filler letters, because the longer list changes how later passes redraw. Version 1 is kept: pass
  `blocklistVersion: 1`. Book settings files don't record a blocklist version, so a saved book is
  made with version 2. Seven printable sets changed and moved to new ids (`…-v2`), with 301s from
  the old files; the other printable files are byte for byte the same.
- 2026-12-25: **themes with more words than fit** (`fallbackWordCounts`). The word search maker
  takes up to 24 of a theme’s words (usually 20 to 24; down to 8 on the smallest grids),
  chosen by the seed, when the whole list can’t go in. A theme that could be made whole gives the same puzzle as before; typed
  word lists are unchanged. In the book builder, theme words longer than the grid are left out
  instead of stopping the book.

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
