# KDP Puzzle Maker

## Project summary

Free, open-source site that makes print-ready puzzle book interiors (word search, sudoku,
mazes) for Amazon KDP sellers in the browser: pick type, trim, difficulty and count, download
one KDP-compliant PDF. Also single-page generators, KDP calculators and guides. AdSense only;
puzzles free for any use. Full plan: `docs/product-plan.md` (don't re-read; this is the summary).

## Working rules

- One task at a time (see checklist). When done: run checks, update this file, commit,
  stop and report (what changed, decisions needed, next task). Wait for "next".
- Subagents: max one, never in parallel, only to save context. Write code yourself.
- Keep this file current: rules, conventions, status. Hard cap 200 lines; trim only when
  it goes over. No history; reference material lives in `docs/`.
- Docs, not memory: Astro Docs MCP before any Astro API work; `tailwind-4-docs` skill
  before any Tailwind setup or classes.

## Reference docs

- KDP rules: `docs/kdp-rules.md`; read before T7, T9, T14, T15.
- Engines and workers (APIs, conventions, decisions): `docs/engines.md`; read before any
  work in `src/lib/puzzles` or `src/lib/workers`. Output changes: `CHANGELOG.md`.
- Project decisions: `docs/decisions.md` (append new ones). Before T10 and T16 read its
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
- Ads: `<AdSlot type>` reserves fixed space, never prints, never sits between settings and
  actions or over a preview; off while `site.adsensePublisherId` is null. No pop-ups or PDF ads.
- Accessibility, performance: semantic HTML, keyboard, visible focus, AA, Lighthouse 95+.

## Stack and versions

- Node 24.22.1 LTS (`.nvmrc`; Astro requires ≥ 22.23.4), npm 11. astro 7.4.2, tailwindcss
  + @tailwindcss/vite 4.3.3, typescript 6.0.3, vitest 5.0.5, @astrojs/check 0.9.12,
  @types/node 24, @astrojs/sitemap 3.7, @astrojs/preact 6.1 + preact 11 + @preact/signals
  2.11, @astrojs/mdx 8.1 + @astrojs/markdown-satteri 0.4 + satteri 0.10 (Astro 7's Markdown
  processor); dev: @testing-library/preact 3.2, happy-dom 21. Geist/Geist Mono woff2 in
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
src/lib/kdp/            KDP rules (single source): data.ts, trims, margins, cover, validate, copy.ts
src/lib/tools/          pure tool logic (book.ts shared) · src/lib/markdown/: Sätteri plugins
src/lib/pdf/            pdf-lib writer
src/lib/workers/        puzzle worker, protocol, runJob, createPuzzleClient (index.ts)
src/components/         AdSlot, Breadcrumbs (+ JSON-LD), JsonLd, FAQ (+ JSON-LD), Prose, RelatedTools
src/components/tools/   <tool>/: islands, state.ts, build-time tables; shared/: book state, fields
src/components/ui/      Preact UI components (index.ts barrel), Icon (Lucide); see /styleguide
src/components/styleguide/  style guide specimens and the ProgressDemo island
src/components/shell/   SiteHeader, SiteFooter, ThemeToggle, ThemeScript (head), GridMark
src/layouts/BaseLayout.astro  HTML shell: meta/OG/canonical, fonts, theme script, skip link
src/layouts/ToolLayout.astro  every tool page: named slots, fixed order, ad rules built in
src/pages/              routes
src/content/            tool-guides/<slug>.mdx, guides/ (CC BY 4.0); schema: src/content.config.ts
src/styles/global.css   design tokens (@theme), base styles, print CSS, utilities
src/assets/fonts/       Geist + Geist Mono woff2 for the web, with OFL.txt
public/fonts/           TTFs for PDF embedding (T10)
data/wordlists/         hand-written themed word lists (CC BY 4.0)
docs/                   product plan, kdp-rules.md, engines.md, keyword-map.html (not shipped)
CHANGELOG.md            output-affecting engine changes
.agents/skills/         installed agent skills (vendored; junctioned into .claude/skills/)
```

Path aliases (also in Vitest): `@lib/*`, `@components/*`, `@layouts/*`, `@config/*`, `@styles/*`.

## Skills and MCP usage

Project skills: `.agents/skills/` (vendored), junctioned into `.claude/skills/` (gitignored;
setup in CONTRIBUTING.md).

- Tailwind: `tailwind-4-docs` (re-sync its snapshot if > 1 week old). Start of any UI task:
  `frontend-design`, `impeccable`, `design-taste-frontend`, `ui-taste`, `ui-ux-pro-max`.
  Before marking UI done: `web-design-guidelines` review of changed UI files; fix findings.
- Engine/library work: `superpowers:test-driven-development`. Bugs: `systematic-debugging`;
  before claiming done: `verification-before-completion`. Reviews: `code-review`, `simplify`.
  PDF checks (T10, T15): `anthropic-skills:pdf`.
- Browser checks: `claude-in-chrome`; if not connected, puppeteer-core + axe-core +
  lighthouse installed in the scratchpad (never the project) against `astro preview`.

MCP: `astro-docs` (mandatory for Astro APIs), `claude-in-chrome`, `ide`; not Claude Docs or
Google Drive. No PRODUCT.md: design skills that ask for it read CLAUDE.md, DESIGN.md and
`docs/product-plan.md` instead.

## Conventions

- TypeScript strict; `import type` for types (verbatimModuleSyntax is on).
- Tests colocated as `src/**/*.test.{ts,tsx}`, node environment; Preact component tests
  start with `// @vitest-environment happy-dom`. Golden values (fixed seed → exact output):
  never edit to make a test pass.
- Engines: pure `generateX({ ...options, seed })` → plain data, plus `verifyX(result)`;
  clear errors on impossible input; RNG via `createRng`/`fork`. Details: `docs/engines.md`.
- All puzzle generation in the app goes through `createPuzzleClient()` (`@lib/workers`):
  it runs jobs in the worker with progress and AbortSignal cancel. Never call engines
  from pages or components. Book items are seeded `deriveSeed(bookSeed, label)`.
- Output versioning (`outputVersion`, `_V1` data, `CHANGELOG.md`): see `docs/engines.md`.
  Values freeze at the first public launch; before that, golden tests may be updated.
- 2-space indent, single quotes, LF endings (`.gitattributes`). Commits: `type: summary (Tn)`.
- All KDP numbers come from `src/lib/kdp`; never hard-code them elsewhere. Rules change:
  update `data.ts` (with `verifiedOn`) and `docs/kdp-rules.md` together.
- Units for print layout: inches in the KDP module (`contentBox()` also returns points);
  convert to PDF points (×72) only in `src/lib/pdf`, using the `@lib/kdp` unit helpers.
- URLs are locked once published; changing one needs a 301 redirect. No trailing slash
  (`trailingSlash: 'never'`, `build.format: 'file'`): links are `/word-search-maker`, never
  `/word-search-maker/`. Slugs live in `src/config/nav.ts`. Use `routePath()` for the
  current path (at build time `Astro.url.pathname` ends in `.html`).

## Task checklist

- [x] T1–T6 foundation, RNG, engines, worker · T7 KDP rules · T8 shell, home, 404 · T8b UI
  components, FAQ, Prose, ToolLayout, /styleguide · T9 spine, T9b cover size calculators
- [ ] **T9c ← current**: /kdp-trim-sizes guide with an embedded margin and gutter calculator,
  the page count planner (placed where the keyword map says; if it lists no slug, propose
  one), and the /kdp-calculators hub.
- [ ] T10 PDF writer (pdf-lib, font embedding, vector grid drawing)
- [ ] T11–T13 Single-page generator pages: word search (T11), sudoku (T12), maze (T13)
- [ ] T14–T16 Book builder: layout and pagination engine + tests (T14); front matter,
  solutions section, PDF export (T15); UI (T16)
- [ ] T17 Legal pages, About, Contact, consent banner integration point

## Visual design

`DESIGN.md` is the source of truth for all UI: ink on #fafafa, Geist Sans/Mono, black CTA
pills, 6px controls, buttons 32/40/48px + 44px touch areas, status never by colour alone, no
eyebrows, no third-party brand names. Tokens in `global.css` `@theme` (Tailwind defaults
removed); use token utilities, never raw hex, no `dark:` (tokens switch themselves).
`data-theme` on `<html>` forces a theme. Print: `.no-print`, `.print-only`. Utilities:
`page-gutter`, `touch-target`, `focus-ring`, `mesh-gradient` (hero), `progress-stripes`.

## UI components

- `/styleguide` shows every component in every state (noindex, out of the sitemap).
- Tools are Preact islands with `@preact/signals` state. Anything usable in a tool lives
  once in `src/components/ui` (zero JS on static pages); page-level pieces stay `.astro`.
- ids are explicit props (no `useId`). Field wires its control through context, so a
  Field and its control must sit in one `.tsx` tree; in `.astro` the control loses its label.
- Status: icon + words, never colour alone. ProgressBar takes onProgress's value as is.

## Tool pages (pattern from T9 and T9b; copy it for T9c–T13)

- Page `src/pages/<slug>.astro` (slug from keyword map, in `nav.ts`) fills ToolLayout's slots;
  actions are md pills, primary first (calculators skip the slot); no ads in the tool.
  Copy lives in `src/content/tool-guides/<slug>.mdx`: frontmatter title, metaTitle,
  description, intro, faq, reviewed; the body is the guide. No KDP number typed by hand:
  MDX imports from `@lib/kdp` (`KDP_VALUES`), frontmatter uses `{name}` tokens.
- Logic in `src/lib/tools/<tool>.ts` (pure, tested): URL parse/serialize (invalid → default
  quietly), validation messages naming the limits, formatting, copy summary. Book settings
  (trim, pages, paper, units) reuse `book.ts`, `createBookState` and `BookFields`.
- Islands in `src/components/tools/<tool>/` (settings + result, `client:load`) share
  `state.ts` signals; replaceState URL sync after the first change; errors after a typing
  pause or blur; a polite sr-only status reads a short result.
- No-JS: a `<noscript>` note plus a build-time table in the guide. JSON-LD: WebApplication
  (price 0) on the page; breadcrumbs and FAQ add their own.

## Pending decisions

- Owner edits all tool guide copy before applying for AdSense (reviewed: true).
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
- Tests that render Astro components use the `node` environment (see `components.test.ts`).
- `astro dev`/`preview` reuse an already running server and print its URL (not always 4321).
- Git Bash rewrites `/path` arguments to Windows paths: `MSYS_NO_PATHCONV=1` for QA scripts.
- Under Claude Code, Vitest hides passing tests' console logs; `env -u CLAUDECODE -u AI_AGENT`.
