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
- Keep this file current: rules, conventions, status. Hard cap 200 lines; trim only when
  it goes over. No history; reference material lives in `docs/`.
- Docs, not memory: Astro Docs MCP before Astro config/integrations/components/content
  collections/routing/build; `tailwind-4-docs` skill before any Tailwind setup or classes.

## Reference docs

- KDP rules: see `docs/kdp-rules.md`; read before T7, T9, T14, T15.
- Engine APIs (RNG, word search, sudoku, maze, workers), shared engine conventions and
  engine decisions: see `docs/engines.md`; read before any work in `src/lib/puzzles` or
  `src/lib/workers`.
- Output changes per engine: `CHANGELOG.md`. Project decisions: `docs/decisions.md`
  (append new ones there).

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
- Ads: `<AdSlot type>` reserves fixed space, never prints, never sits between tool settings
  and Download/Print or over a puzzle preview; nothing renders while
  `site.adsensePublisherId` is null. No pop-ups, interstitials or ads in PDFs.
- Accessibility and performance: semantic HTML, keyboard support, visible focus, AA contrast,
  Lighthouse 95+.

## Stack and versions

- Node 24.22.1 LTS (`.nvmrc`; Astro requires ≥ 22.23.4), npm 11. astro 7.4.2, tailwindcss
  + @tailwindcss/vite 4.3.3, typescript 6.0.3, vitest 5.0.5, @astrojs/check 0.9.12,
  @types/node 24, @astrojs/sitemap 3.7. Geist + Geist Mono woff2 committed in
  `src/assets/fonts/` (OFL.txt), loaded by the Astro Fonts API (local provider).
  No UI framework, no linter (yet). Planned: pdf-lib (T10).
- Browser floor = Tailwind 4's: Safari 16.4+, Chrome 111+, Firefox 128+. Don't use CSS or
  JS that needs newer browsers without a fallback.

## Commands

`npm run dev` (agents: `npx astro dev --background`, stop with `astro dev stop`),
`npm run check` (astro check), `npm test` (vitest run), `npm run build` (to `dist/`).
CI (`.github/workflows/ci.yml`): `npm ci`, check, test, build on every push and PR.

## Folder map

```
src/config/site.ts      site name, description, URL, repoUrl, adsensePublisherId (null = ads off)
src/config/nav.ts       nav links (header, mobile menu, footer, 404)
src/config/routes.ts    routePath(): Astro.url.pathname → public URL (no .html, no slash)
src/lib/puzzles/        engines + RNG + versions.ts (pure TS, MIT later); index.ts re-exports
src/lib/puzzles/wordsearch/  word search engine; blocklist.ts = two-tier blocklist
src/lib/puzzles/sudoku/      sudoku engine; techniques.ts = rater techniques + bands
src/lib/puzzles/maze/        maze engine; grid.ts = the one neighbour lookup (MazeGrid)
src/lib/kdp/            KDP rules (single source of truth): data.ts tables, trims, margins, cover, validate
src/lib/pdf/            pdf-lib writer
src/lib/workers/        puzzle worker, protocol, runJob, createPuzzleClient (index.ts)
src/components/         AdSlot, Breadcrumbs (+ JSON-LD), JsonLd, Icon, tool islands
src/components/shell/   SiteHeader, SiteFooter, ThemeToggle, ThemeScript (head), GridMark
src/layouts/BaseLayout.astro  HTML shell: meta/OG/canonical, fonts, theme script, skip link
src/pages/              routes
src/content/guides/     guide content (CC BY 4.0)
src/styles/global.css   design tokens (@theme), base styles, print CSS, utilities
src/assets/fonts/       Geist + Geist Mono woff2 for the web, with OFL.txt
public/fonts/           TTFs for PDF embedding (T10)
data/wordlists/         hand-written themed word lists (CC BY 4.0)
docs/                   product plan, kdp-rules.md, engines.md, keyword-map.html (not shipped)
CHANGELOG.md            output-affecting engine changes
.agents/skills/         installed agent skills (vendored; junctioned into .claude/skills/)
```

Path aliases (tsconfig, also work in Vitest): `@lib/*`, `@components/*`, `@layouts/*`,
`@config/*`, `@styles/*`.

## Skills and MCP usage

Project skills: `.agents/skills/` (vendored), junctioned into `.claude/skills/`
(gitignored; fresh-clone setup in CONTRIBUTING.md).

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

MCP: `astro-docs` (mandatory for Astro APIs), `claude-in-chrome`, `ide` (getDiagnostics).
Claude Docs and Google Drive are not used.
No PRODUCT.md: product context lives in CLAUDE.md, DESIGN.md and `docs/product-plan.md`;
design skills that ask for PRODUCT.md should read those instead.

## Conventions

- TypeScript strict (`astro/tsconfigs/strict`); `import type` for types
  (verbatimModuleSyntax is on).
- Tests colocated as `src/**/*.test.ts`, node environment. Golden values (fixed seed →
  exact output): never edit to make a test pass.
- Engines: pure functions `generateX({ ...options, seed })` returning plain data
  (serializable for Workers), plus `verifyX(result)`. Throw clear errors on impossible
  input. RNG via `createRng`/`fork` only; fork per puzzle. Details: `docs/engines.md`.
- All puzzle generation in the app goes through `createPuzzleClient()` (`@lib/workers`):
  it runs jobs in the worker with progress and AbortSignal cancel. Never call engines
  from pages or components. Book items are seeded `deriveSeed(bookSeed, label)`.
- Output versioning: every engine result carries `outputVersion`. Output-affecting data
  is versioned (`_V1`, `_V2`; never edit a published version) and recorded in settings.
  Algorithm changes that alter output bump `outputVersion` + a `CHANGELOG.md` entry.
  outputVersion values freeze at the first public launch; before that, golden tests may
  be updated.
- 2-space indent, single quotes in TS/Astro, LF line endings (`.gitattributes`).
- All KDP numbers come from `src/lib/kdp`; never hard-code them elsewhere. Rules change:
  update `data.ts` (with `verifiedOn`) and `docs/kdp-rules.md` together.
- Units for print layout: inches in the KDP module (`contentBox()` also returns points);
  convert to PDF points (×72) only in `src/lib/pdf`, using the `@lib/kdp` unit helpers.
- Commit messages: `type: summary (Tn)`.
- URLs are locked once published; changing one needs a 301 redirect. No trailing slash
  (`trailingSlash: 'never'`, `build.format: 'file'`): links are `/word-search-maker`, never
  `/word-search-maker/`. Slugs live in `src/config/nav.ts`. Use `routePath()` for the
  current path (at build time `Astro.url.pathname` ends in `.html`).

## Task checklist

- [x] T1 Foundation · T2 RNG · T3 Word search · T4 Sudoku · T5 Maze engines · T6 Worker
- [x] T7 KDP rules module · T8 Tokens, fonts, shell, AdSlot, print styles, home, 404, sitemap
- [ ] **T8b UI components (buttons, form controls, segmented control, callout, progress bar,
  FAQ, tool-page layout) and a style guide page ← current**
- [ ] T9 KDP calculator pages (spine, cover, margins), each with a guide area
- [ ] T10 PDF writer (pdf-lib, font embedding, vector grid drawing)
- [ ] T11–T13 Single-page generator pages: word search (T11), sudoku (T12), maze (T13)
- [ ] T14 Book builder: layout and pagination engine + tests
- [ ] T15 Book builder: front matter, solutions section, PDF export
- [ ] T16 Book builder UI
- [ ] T17 Legal pages, About, Contact, consent banner integration point

## Visual design

`DESIGN.md` (repo root) is the source of truth for all UI: ink on #fafafa, 1px borders,
Geist Sans/Mono (SIL OFL), black CTA pills, 6px controls, buttons 32/40/48px via
`min-height` + 44px touch hit areas, AA status tokens never shown by colour alone.
Neutral token names; never a third-party brand's name, logo or wordmark.
Tokens: `src/styles/global.css` `@theme` (Tailwind's default colours, type sizes, radii,
shadows removed). Use token utilities (`bg-surface`, `text-body-md`, `min-h-button-md`),
never raw hex. Colour tokens hold light values; `global.css` overrides them for dark, so
token utilities need no `dark:`. No eyebrow labels above headings. `data-theme` on `<html>`
forces light/dark, none = system. Print: `.no-print`, `.print-only`; header, footer, nav,
ads never print. Utilities: `page-gutter`, `touch-target`, `mesh-gradient` (hero only).

## Notes for later tasks

Read the "T7 follow-ups" and "PDF fonts" entries in `docs/decisions.md` before T9, T10 and
T16 (trims per tool, 0.75 pt minimum line, TTF fonts for pdf-lib, page limit wording).

## Pending decisions

- Brand name and domain are still to be chosen (placeholders in `src/config/site.ts`).
- Owner review of both blocklist tiers (`wordsearch/blocklist.ts`).
- Maze preset sizes must be checked against a minimum printed cell size per trim size in
  T13 (roughly 0.4" for kids' mazes, at least 0.15" for adults).

## Gotchas

- Tailwind scans every non-gitignored file for classes. `.agents/`, `docs/`, `DESIGN.md`
  and `CHANGELOG.md` are excluded with `@source not` in `global.css`; exclude any new
  non-site folder or root doc that holds HTML/MD.
- `.agents/skills/tailwind-4-docs/references/docs-source.txt` is `skip-worktree` (local
  snapshot metadata). Re-sync: `python .agents/skills/tailwind-4-docs/scripts/sync_tailwind_docs.py --accept-docs-license`.
- nvm-windows `nvm use` switches Node globally on this machine.
- Astro 6+: tests that render Astro components must use the `node` environment
  (Container API, see `src/components/components.test.ts`).
- `astro dev`/`preview` reuse an already running server and print its URL (not always 4321).
- The Fonts API npm provider fails on this repo's path (spaces); fonts use the local
  provider with files in `src/assets/fonts/`.
- Under Claude Code (`CLAUDECODE`/`AI_AGENT` env), Vitest hides console logs of passing
  tests (e.g. engine timings). Run with `env -u CLAUDECODE -u AI_AGENT` to see them.
