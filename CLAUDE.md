# KDP Puzzle Maker

## Project summary

Free, open-source website that generates print-ready puzzle book interiors (word search,
sudoku, mazes) for Amazon KDP sellers, entirely in the browser.
Users pick puzzle type, trim size, difficulty and count, then download one KDP-compliant PDF.
Also: free single-page generators, KDP calculators (spine, cover, margins) and guides.
Income is AdSense only; generated puzzles are free for any use, including commercial.
Full plan: `docs/product-plan.md` (don't re-read; this file is the summary).

## Working rules

- One task at a time (see checklist). When done: run checks, update this file, commit,
  stop and report (what changed, decisions needed, next task). Wait for "next".
- Subagents: max one, never in parallel, only to save context (broad search, review pass).
  Write code yourself.
- Keep this file current and under ~200 lines: facts, rules, status. No history.
- Docs, not memory: Astro Docs MCP before Astro config/integrations/components/content
  collections/routing/build; `tailwind-4-docs` skill before any Tailwind setup or classes.

## Constraints (non-negotiable)

- 100% static: Astro + Tailwind 4 + TypeScript (strict). No backend, database, accounts,
  payments or secrets. Hosted on Cloudflare Pages.
- Everything free, including commercial use of generated books.
- No AI in puzzle generation. Every puzzle is algorithmic with a seeded RNG (mulberry32):
  same seed, identical output. Never `Math.random()` in `src/lib`.
- Engines live in `src/lib/puzzles`: no DOM dependencies, run in Web Workers, later shipped
  as an MIT npm package. App is AGPL-3.0. Word lists and guides are CC BY 4.0.
- PDFs: pdf-lib, vector drawing, embedded SIL OFL fonts. No raster puzzles.
- Guide text, FAQs, headings are static HTML. JS only for tools (Astro islands). Pages must
  make sense with JS disabled.
- All KDP rules live in ONE module (`src/lib/kdp`) with tests.
- Ads: `<AdSlot>` reserves its space (no layout shift), hidden in print, never between tool
  settings and Download/Print buttons, disabled while `site.adsensePublisherId` is null
  (`src/config/site.ts`). No pop-ups or interstitials. No ads in generated PDFs.
- Accessibility and performance: semantic HTML, keyboard support, visible focus, AA contrast,
  Lighthouse 95+.

## KDP rules table (plan section 4; re-verify against KDP help pages before launch)

| Rule | Value |
|---|---|
| Trim sizes (MVP) | 8.5×11", 8×10", 6×9", 5×8" |
| Page size | Exactly the trim size (no bleed). Bleed adds 0.125" to width, 0.25" to height |
| File | One page per PDF page, not spreads |
| Minimum page count | 24 (paperback) |
| Page count | Even; pad with a blank page (KDP rounds up) |
| Gutter (inside) by page count | 24–150: 0.375"; 151–300: 0.5"; 301–500: 0.625"; 501–700: 0.75"; 701–828: 0.875" |
| Outside margins | ≥ 0.25" without bleed, ≥ 0.375" with bleed |
| Spine width | White: pages × 0.002252"; cream: pages × 0.0025" |
| Spine text | Only on books over ~79 pages; calculator must warn otherwise |
| Cover (full wrap) width | bleed + back + spine + front + bleed, bleed = 0.125" |
| Fonts | Must be embedded in the PDF |

Puzzle interiors use no bleed; keep all content inside margins.

## Stack and versions

- Node 24.22.1 LTS (`.nvmrc`; Astro requires ≥ 22.23.4). npm 11.
- astro 7.4.2, tailwindcss + @tailwindcss/vite 4.3.3, typescript 6.0.3,
  vitest 5.0.5, @astrojs/check 0.9.12, @types/node 24. No UI framework, no linter (yet).
- Planned: pdf-lib (T10).

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Dev server (agents: `npx astro dev --background`, stop with `astro dev stop`) |
| `npm run check` | `astro check` (types in .astro + .ts) |
| `npm test` | `vitest run` |
| `npm run build` | Static build to `dist/` |

CI (`.github/workflows/ci.yml`): `npm ci`, check, test, build on every push and PR
(`gh run list`). Also `test:watch`, `preview`.

## Folder map

```
src/config/site.ts      site name, URL, repoUrl, adsensePublisherId (null = ads off)
src/lib/puzzles/        engines + RNG (pure TS, MIT later); index.ts re-exports all
src/lib/puzzles/wordsearch/  word search engine; blocklist.ts = profanity/slur list
src/lib/kdp/            KDP rules module (single source of truth)
src/lib/pdf/            pdf-lib writer
src/lib/workers/        Web Worker wrappers
src/components/         Astro components (AdSlot, header, footer, tool islands)
src/layouts/Layout.astro  base HTML shell; imports global.css
src/pages/              routes
src/content/guides/     guide content (CC BY 4.0)
src/styles/global.css   Tailwind entry (tokens arrive in T8)
public/fonts/           SIL OFL fonts (served + embedded in PDFs)
data/wordlists/         hand-written themed word lists (CC BY 4.0)
docs/                   product-plan.{md,pdf}, keyword-map.html (not shipped)
.agents/skills/         installed agent skills (vendored)
.claude/skills/         junctions to .agents/skills (gitignored)
```

Path aliases (tsconfig, also work in Vitest): `@lib/*`, `@components/*`, `@layouts/*`,
`@config/*`, `@styles/*`.

## Skills and MCP usage

Project skills: `.agents/skills/` (vendored), linked by junctions in `.claude/skills/`
(gitignored; picked up next session). Fresh clone, after creating `.claude\skills`:
`Get-ChildItem .agents\skills -Directory | % { cmd /c mklink /J ".claude\skills\$($_.Name)" $_.FullName }`

| When | Use |
|---|---|
| Any Tailwind setup/classes | `tailwind-4-docs` (snapshot in `references/docs/`; re-sync if > 1 week old) |
| Start of any UI task | `frontend-design`, `impeccable`, `design-taste-frontend`, `ui-taste`, `ui-ux-pro-max` |
| Before marking UI done | `web-design-guidelines` review of changed UI files; fix what it flags |
| Review pass on a branch | `code-review` (project) or built-in `/code-review`, `simplify` |
| Engine/library work | `superpowers:test-driven-development` |
| Bugs, failing tests | `superpowers:systematic-debugging` |
| Before claiming done | `superpowers:verification-before-completion` |
| PDF output checks (T10, T15) | `anthropic-skills:pdf` (inspect fonts, page sizes) |
| Visual/browser checks | `claude-in-chrome` skill + MCP, or `run` skill |

MCP: `astro-docs` (mandatory for Astro APIs), `claude-in-chrome` (browser checks), `ide`
(getDiagnostics). Claude Docs and Google Drive are not used.

## Conventions

- TypeScript strict (`astro/tsconfigs/strict`); `import type` for types
  (verbatimModuleSyntax is on).
- Tests colocated as `src/**/*.test.ts`, node environment.
- Engines: pure functions `generateX({ ...options, seed })` returning plain data
  (serializable for Workers). Throw clear errors on impossible input.
- 2-space indent, single quotes in TS/Astro, LF line endings (`.gitattributes`).
- Units for print layout: inches in the KDP module; convert to PDF points (×72) only in
  `src/lib/pdf`.
- Commit messages: `type: summary (Tn)`.
- RNG (`@lib/puzzles/rng`): `createRng(seed: number | string)` → `{ seed, next, int(min, max),
  bool(p), pick, shuffle (copy), weightedPick(items, weights), fork(label) }`. Engines take
  an `Rng`, never `Math.random` (a guard test fails the build). Always fork per puzzle
  (`rng.fork('puzzle-17')`) so one puzzle's draws never shift another's.
- Word search (`@lib/puzzles`): `generateWordSearch({ words, size | rows+cols (10–25),
  directions, seed, allowOverlap?=true, filler?='frequency'|'wordLetters',
  maxAttempts?=50000, blocklist?=BLOCKLIST })` → `{ grid, placements[{ word, display,
  start, direction, cells }], warnings, seed, settings }`. Regenerate with
  `generateWordSearch({ ...settings, seed })`. `verifyWordSearch(result, blocklist?)` →
  `{ ok, problems }` (book builder runs it before export). Also `wordSearchPresets`
  (easy/medium/hard), `findOccurrences(grid, word)`, `BLOCKLIST` (owner review pending).
- Engine test helpers in `src/lib/puzzles/__tests__/helpers.ts`: `forEachSeed(n, fn)`,
  `expectDeterministic(generate, seed)`. Golden values (RNG, word search): never edit to pass.

## Task checklist

- [x] T1 Foundation · T2 Seeded RNG + test helpers · T3 Word search engine + tests
- [ ] **T4 Sudoku engine + tests (uniqueness check, human-style difficulty rating) ← current**
- [ ] T5 Maze engine + tests (backtracker + Wilson, BFS solution)
- [ ] T6 Web Worker wrapper + progress reporting
- [ ] T7 KDP rules module + tests (trim, margins, gutter, spine, cover size, page count)
- [ ] T8 Design system + site shell (tokens, fonts, layout, header/footer, AdSlot, print CSS),
  following `DESIGN.md`
- [ ] T9 KDP calculator pages (spine, cover, margins), each with a guide area
- [ ] T10 PDF writer (pdf-lib, font embedding, vector grid drawing)
- [ ] T11 Word search single-page generator page
- [ ] T12 Sudoku single-page generator page
- [ ] T13 Maze single-page generator page
- [ ] T14 Book builder: layout and pagination engine + tests
- [ ] T15 Book builder: front matter, solutions section, PDF export
- [ ] T16 Book builder UI
- [ ] T17 Legal pages, About, Contact, consent banner integration point, sitemap, robots

## Visual design

`DESIGN.md` (repo root, from the owner) is the source of truth for all UI: a Vercel-style
Geist system (ink #171717 on #fafafa canvas, hairline borders, Geist Sans/Mono, black
pills for CTAs, 6px controls). Follow its tokens; borrow the style only, never Vercel's
name, logo or wordmark. Geist is SIL OFL, so it also fits the PDF font rule.

## Pending decisions

- Brand name and domain are still to be chosen (placeholders in `src/config/site.ts`).

## Decisions log

- Node 24 LTS pinned in `.nvmrc` (Astro 7 needs ≥ 22.23.4; local 22.15 was too old).
- Tailwind via `astro add tailwind` (`@tailwindcss/vite`); no tailwind.config.js.
- Vitest config uses Astro's `getViteConfig()` so aliases and Astro settings apply.
- No ESLint/Prettier for now: strict TS + `astro check` cover T1; revisit if needed.
- TS preset `strict`, not `strictest` (avoids `!` noise in grid-indexing code).
- Tailwind docs snapshot is local-only (license: source-available); gitignored.
- RNG: mulberry32 (uint32 state). String seeds: low 32 bits of cyrb53 (`h1`), over UTF-16
  code units. Number seeds must be finite integers, taken mod 2^32 (-1 → 4294967295).
- `int()` uses rejection sampling on raw uint32 (unbiased); range ≤ 2^32 values.
- `fork(label)` = `createRng(cyrb53_32(label, parentSeed))`: depends only on the parent's
  seed and label, never advances the parent, ignores how far the parent has advanced.
- Math.random guard (`src/lib/math-random-guard.test.ts`) scans `src/lib` with `node:fs`,
  not `import.meta.glob`: the Vitest fs module cache froze glob results. Cache stays on.
- Word search: 8 directions (rows grow down), canonical `DIRECTIONS` order. Presets: easy
  E,S; medium +SE,NE; hard all 8 + `wordLetters` filler (50% English, 50% word letters).
- Overlap on by default, but only for crossing words, never along one line. Placement:
  longest first, DFS + backtracking, `maxAttempts` fit checks per round, 3 rounds from
  `fork('place-N')`; fill from `fork('fill-N')`.
- Cleanup scans listed + blocked words in 8 directions. Allowed only if wholly inside one
  placement (CAT in CATS: warned). Else redraw just its filler cells, max 100 passes, then
  throw; one made only of placed letters restarts placement. A listed word containing a
  blocked word (forwards) throws. Blocklist skips Scunthorpe-prone words (see file);
  editing it can change existing seeds' grids (golden test uses `blocklist: []`).
- Accented letters (Café) are rejected, not folded; owner may revisit.

## Gotchas

- Tailwind scans every non-gitignored file for classes. `.agents/` and `docs/` are excluded
  (and `DESIGN.md`) with `@source not` in `global.css`; exclude any new non-site folder
  that holds HTML/MD.
- `.agents/skills/tailwind-4-docs/references/docs-source.txt` is `skip-worktree` (local
  snapshot metadata). Re-sync: `python .agents/skills/tailwind-4-docs/scripts/sync_tailwind_docs.py --accept-docs-license`.
- nvm-windows `nvm use` switches Node globally on this machine.
- Astro 6+: tests that render Astro components must use the `node` environment.
- Under Claude Code (`CLAUDECODE`/`AI_AGENT` env), Vitest hides console logs of passing
  tests (e.g. the word search timing). Run with `env -u CLAUDECODE -u AI_AGENT` to see them.
