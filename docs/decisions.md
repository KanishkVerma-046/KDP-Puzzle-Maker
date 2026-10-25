# Decisions log

Project-level decisions (tooling, setup, design). Engine decisions live in
`docs/engines.md`.

- Node 24 LTS pinned in `.nvmrc` (Astro 7 needs ≥ 22.23.4; local 22.15 was too old).
- Tailwind via `astro add tailwind` (`@tailwindcss/vite`); no tailwind.config.js.
- Vitest config uses Astro's `getViteConfig()` so aliases and Astro settings apply.
- No ESLint/Prettier for now: strict TS + `astro check` cover T1; revisit if needed.
- TS preset `strict`, not `strictest` (avoids `!` noise in grid-indexing code).
- Tailwind docs snapshot is local-only (license: source-available); gitignored.
- Math.random guard (`src/lib/math-random-guard.test.ts`) scans `src/lib` with `node:fs`,
  not `import.meta.glob`: the Vitest fs module cache froze glob results. Cache stays on.
- DESIGN.md: token names made neutral (link, accent, surface, border); one line credits
  the inspiration. Link blue darkened to #0068d6 and mute to #6b6b6b to pass AA on the
  canvas (#0070f3 was 4.36:1, #8f8f8f 3.10:1). Status tokens added with light and dark
  values, all ≥ 4.5:1 on canvas, surface and their soft backgrounds.
- Output versioning (all engines): `outputVersion` per result, versioned data constants,
  `CHANGELOG.md` for output changes; old algorithms are not kept.
- Bulk engine tests (300+ seeds) set an explicit `{ timeout: 60_000 }`: the word search
  bulk test took ~3.7 s alone and hit Vitest's 5 s default once the maze bulk tests ran
  in parallel.
- Mazes (T5): Prim's added alongside backtracker and Wilson (plan listed two). Presets use
  backtracker for easy (kids: long corridors, few dead ends) and Wilson for medium/hard
  (uniform, more branching); Prim is available but unused by presets because its
  solutions are short and direct. Metrics gained `junctions` (branch points on the
  solution) to feed the score. Details in `docs/engines.md`.
- Maze junctions metric and score formula (`solutionLength + turns + 3 × junctions`) kept
  as is; maze presets kept for now (size check per trim size pending, see CLAUDE.md).
- CLAUDE.md: hard cap 200 lines; trim only when it goes over.
- Workers (T6): one pure `runJob` shared by the worker, the main-thread fallback and the
  tests; the worker file is a thin shell over `createJobHost`. Abort terminates the
  worker as well as sending `cancel` (engines are synchronous, so a cancel message is
  only read between items). Labels must be unique per job (they seed the items). Jobs
  are validated before any item runs. Yielding uses `scheduler.yield`, then a
  MessageChannel round trip, then `setTimeout(0)`: chained zero timeouts are clamped
  to 4 ms, which would add over a second to a 300-puzzle book. Vite's default `iife`
  worker format is kept (one self-contained file); switch to `worker.format: 'es'` if
  the worker ever needs code splitting. The fallback loads `run-job` dynamically so
  the page bundle stays small (~6 KB vs ~30 KB with the engines). Protocol and details
  in `docs/engines.md`.
- KDP rules (T7): verified 2026-10-25 against four KDP help pages (`docs/kdp-rules.md`).
  Tables in `src/lib/kdp/data.ts` carry `sourceUrl`, `verifiedOn` and `verified`; a value
  that can't be re-checked keeps its old number with `verified: false` and is marked
  "unverified" in the doc (none needed this time). All 16 US paperback trims are in the
  data (the UI picks which to offer). Groundwood paper included (current option, spine
  0.00235"/page). Standard colour spine uses the cover page's 0.002252" (the submission
  page lists only one colour factor, 0.002347"). The print options page's US paperback
  table currently shows only 5×8; the full table comes from the margins and submission
  pages, which agree. Spine text follows KDP's 79-page rule (`>= 79`); with even page
  counts that means 80 in practice, matching Cover Creator.
- Margin profiles: `minimum` = KDP's minimums; `recommended` (default) = gutter + 0.125",
  top/bottom/outside + 0.25" (0.5" without bleed, 0.625" with). One constant,
  `MARGIN_ALLOWANCES`. Margins are measured from the PDF page edge, bleed included.
- Cover safe zones: front/back inset 0.125" on every side (trim lines and folds; covers
  the 0.0625" fold variance); spine inset 0.0625" at the sides, 0.125" top and bottom,
  and none when spine text isn't allowed. `coverSize()` normalizes the page count first.
- `validateInterior()` also checks the minimum line weight (0.75 pt, KDP submission
  guidelines) when `minLineWidth` is passed: puzzle grids are thin lines. Page size
  tolerance is 0.001".
- KDP functions take `TrimSize` objects (`getTrim(id)`), so tests and a later custom trim
  size can pass their own.
