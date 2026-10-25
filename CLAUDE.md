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

- KDP rules: `docs/kdp-rules.md`; read before T7, T9, T14, T15.
- Engines and workers (APIs, conventions, decisions): `docs/engines.md`; read before any
  work in `src/lib/puzzles` or `src/lib/workers`. Output changes: `CHANGELOG.md`.
- Project decisions: `docs/decisions.md` (append new ones). Before T9, T10 and T16 read its
  "T7 follow-ups" and "PDF fonts" entries (trims per tool, 0.75 pt lines, TTFs, page limits).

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
- Accessibility, performance: semantic HTML, keyboard, visible focus, AA, Lighthouse 95+.

## Stack and versions

- Node 24.22.1 LTS (`.nvmrc`; Astro requires ≥ 22.23.4), npm 11. astro 7.4.2, tailwindcss
  + @tailwindcss/vite 4.3.3, typescript 6.0.3, vitest 5.0.5, @astrojs/check 0.9.12,
  @types/node 24, @astrojs/sitemap 3.7, @astrojs/preact 6.1 + preact 11 + @preact/signals
  2.11; dev: @testing-library/preact 3.2, happy-dom 21. Geist/Geist Mono woff2 in
  `src/assets/fonts/` (Fonts API, local provider). No linter yet. Planned: pdf-lib (T10).
- Browser floor = Tailwind 4's: Safari 16.4+, Chrome 111+, Firefox 128+. Don't use CSS or
  JS that needs newer browsers without a fallback.

## Commands

`npm run dev` (agents: `npx astro dev --background`, stop with `astro dev stop`),
`npm run check` (astro check), `npm test` (vitest run), `npm run build` (to `dist/`).
CI (`.github/workflows/ci.yml`): `npm ci`, check, test, build on every push and PR.

## Folder map

```
src/config/             site.ts (name, URL, adsensePublisherId: null = ads off), nav.ts (all
                        nav links), routes.ts (routePath: Astro.url.pathname → public URL)
src/lib/puzzles/        engines + RNG + versions.ts (pure TS, MIT later); index.ts re-exports
src/lib/puzzles/{wordsearch,sudoku,maze}/  engines (blocklist.ts, techniques.ts, grid.ts)
src/lib/kdp/            KDP rules (single source of truth): data.ts tables, trims, margins, cover, validate
src/lib/pdf/            pdf-lib writer
src/lib/workers/        puzzle worker, protocol, runJob, createPuzzleClient (index.ts)
src/components/         AdSlot, Breadcrumbs (+ JSON-LD), JsonLd, FAQ (+ JSON-LD), Prose
src/components/ui/      Preact UI components (index.ts barrel), Icon (Lucide); see /styleguide
src/components/styleguide/  style guide specimens and the ProgressDemo island
src/components/shell/   SiteHeader, SiteFooter, ThemeToggle, ThemeScript (head), GridMark
src/layouts/BaseLayout.astro  HTML shell: meta/OG/canonical, fonts, theme script, skip link
src/layouts/ToolLayout.astro  every tool page: named slots, fixed order, ad rules built in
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
| Bugs, failing tests / before claiming done | `superpowers:systematic-debugging` / `superpowers:verification-before-completion` |
| PDF output checks (T10, T15) | `anthropic-skills:pdf` (inspect fonts, page sizes) |
| Visual/browser checks | `claude-in-chrome`; if not connected, puppeteer-core + axe-core + lighthouse installed in the scratchpad (never the project) against `astro preview` |

MCP: `astro-docs` (mandatory for Astro APIs), `claude-in-chrome`, `ide` (getDiagnostics).
Claude Docs and Google Drive are not used.
No PRODUCT.md: product context lives in CLAUDE.md, DESIGN.md and `docs/product-plan.md`;
design skills that ask for PRODUCT.md should read those instead.

## Conventions

- TypeScript strict (`astro/tsconfigs/strict`); `import type` for types
  (verbatimModuleSyntax is on).
- Tests colocated as `src/**/*.test.{ts,tsx}`, node environment; Preact component tests
  start with `// @vitest-environment happy-dom`. Golden values (fixed seed → exact output):
  never edit to make a test pass.
- Engines: pure functions `generateX({ ...options, seed })` returning plain data
  (serializable for Workers), plus `verifyX(result)`. Throw clear errors on impossible
  input. RNG via `createRng`/`fork` only; fork per puzzle. Details: `docs/engines.md`.
- All puzzle generation in the app goes through `createPuzzleClient()` (`@lib/workers`):
  it runs jobs in the worker with progress and AbortSignal cancel. Never call engines
  from pages or components. Book items are seeded `deriveSeed(bookSeed, label)`.
- Output versioning: every engine result carries `outputVersion`. Output-affecting data
  is versioned (`_V1`, `_V2`; never edit a published version) and recorded in settings.
  Output-changing algorithm edits bump `outputVersion` + a `CHANGELOG.md` entry. Values
  freeze at the first public launch; before that, golden tests may be updated.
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

- [x] T1–T6 foundation, RNG, engines, worker · T7 KDP rules · T8 shell, home, 404 · T8b UI
  components, FAQ, Prose, ToolLayout, /styleguide
- [ ] **T9 KDP calculator pages (spine, cover, margins), each with a guide area ← current**
- [ ] T10 PDF writer (pdf-lib, font embedding, vector grid drawing)
- [ ] T11–T13 Single-page generator pages: word search (T11), sudoku (T12), maze (T13)
- [ ] T14–T16 Book builder: layout and pagination engine + tests (T14); front matter,
  solutions section, PDF export (T15); UI (T16)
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
ads never print. Utilities: `page-gutter`, `touch-target`, `focus-ring`, `mesh-gradient`
(hero only).

## UI components

- `/styleguide` shows every component in every state (noindex, out of sitemap/robots).
- Tools are Preact islands (`client:visible`/`client:idle`, `client:load` only if needed),
  state in `@preact/signals`. Anything usable in a tool lives once in `src/components/ui`
  (static pages render it with no client directive: zero JS); page-level pieces stay `.astro`.
- Tool pages use `ToolLayout` and only fill its slots (intro, settings, actions, preview,
  guide, related, faq). Never put ads in the tool region (CSS hides them anyway).
- ids are explicit props (no `useId`). Field wires its control through context, so a
  Field and its control must sit in one `.tsx` tree; in `.astro` the control loses its label.
- Status: icon + words, never colour alone. ProgressBar takes onProgress's value as is.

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
  (Container API with the Preact renderer, see `src/components/components.test.ts`).
- `astro dev`/`preview` reuse an already running server and print its URL (not always 4321).
- Under Claude Code (`CLAUDECODE`/`AI_AGENT` env), Vitest hides console logs of passing
  tests (e.g. engine timings). Run with `env -u CLAUDECODE -u AI_AGENT` to see them.
