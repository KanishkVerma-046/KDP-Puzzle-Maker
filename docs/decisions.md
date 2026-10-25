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
